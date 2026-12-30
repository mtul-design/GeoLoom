// Open layers added in GeoLoom 1.0.8: public HTTPS tile services without API keys.
// Metadata feeds the layer library and details dialog; imagery.js builds raster
// providers from OPEN_RASTERS, and syncOpenVectorLayers() drives local/live GeoJSON.
const OPEN_GROUPS = {
 base: {label:'Основные карты', desc:'Карты, на которых строится всё остальное. Активной может быть только одна основа.'},
 vector: {label:'Векторные слои', desc:'Подписи, границы, вода и изолинии поверх выбранной основы.'},
 basemaps: {label:'Подложки и стили', desc:'Топографические и справочные карты, которые можно наложить на основу.'},
 satellite: {label:'Спутниковые снимки', desc:'Открытые мозаики и дневные снимки Земли.'},
 relief: {label:'Рельеф и океан', desc:'Батиметрия, цветовая отмывка рельефа и дно мирового океана.'},
 earth: {label:'Земля, вода, геология', desc:'Почвы, поверхностные воды и геологические карты.'},
 climate: {label:'Климат', desc:'Климатические классы и модельные поля погоды.'},
 weather: {label:'Погода · ECMWF Open Data', desc:'Температура и ветер ECMWF Open Data на разных высотах.'},
 data: {label:'Данные и освещение', desc:'Земной покров и ночные огни.'},
 society: {label:'Население и общество', desc:'Оценки численности населения.'},
 places: {label:'Места и объекты', desc:'Аэропорты, достопримечательности и справочные точки.'},
 events: {label:'События', desc:'Землетрясения и другие наблюдаемые явления.'}
};
const OPEN_RASTERS = {
 opentopo: {
  title:'OpenTopoMap', group:'basemaps', preview:'opentopo', opacity:100, tileSize:256,
  desc:'Топографическая карта мира: рельеф, высоты, лес и дороги.',
  details:'© OpenStreetMap contributors, SRTM и Sonny · стиль OpenTopoMap, CC BY-SA 3.0. Публичный сервер без SLA; тайлы z0–17.',
  source:'OpenTopoMap · OpenStreetMap · SRTM и Sonny', url:'https://opentopomap.org/about',
  attribution:'<a href="https://opentopomap.org/">© OpenTopoMap</a> · © <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>, SRTM и Sonny · <a href="https://creativecommons.org/licenses/by-sa/3.0/">CC BY-SA 3.0</a>',
  urlTemplate:'https://tile.opentopomap.org/{z}/{x}/{y}.png', minzoom:0, maxzoom:17, opaque:true
 },
 'mapterhorn-imagery': {
  title:'Mapterhorn Imagery', group:'satellite', preview:'mapterhorn', opacity:100, tileSize:512,
  desc:'Свежая открытая мозаика: Sentinel-2 10 м на весь мир, Blue Marble и аэросъёмка Швейцарии.',
  details:'Открытые источники Copernicus, NASA и swisstopo; полный список атрибуции — на mapterhorn.com/attribution. Тайлы WebP 512 px, z0–16.',
  source:'Mapterhorn · Copernicus / NASA / swisstopo', url:'https://mapterhorn.com/attribution',
  attribution:'<a href="https://mapterhorn.com/attribution">Mapterhorn Imagery</a> · открытые данные Copernicus / NASA / swisstopo и др.',
  urlTemplate:'https://tiles.mapterhorn.com/imagery/{z}/{x}/{y}.webp', minzoom:0, maxzoom:16, opaque:true
 },
 'nasa-gibs': {
  title:'NASA GIBS · MODIS Terra', group:'satellite', preview:'nasa', opacity:100, tileSize:256,
  desc:'Дневной снимок Земли MODIS Terra True Color за 1 июля 2024 года.',
  details:'Проверенный снимок MODIS Terra Corrected Reflectance True Color (01.07.2024) через NASA GIBS, WMTS z0–9. Другие продукты GIBS (Blue Marble, VIIRS) доступны на сайте NASA.',
  source:'NASA GIBS · ESDIS', url:'https://nasa-gibs.github.io/gibs-api-docs/',
  attribution:'<a href="https://earthdata.nasa.gov/gibs">NASA EOSDIS GIBS</a> · MODIS Terra True Color, 01.07.2024',
  urlTemplate:'https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/MODIS_Terra_CorrectedReflectance_TrueColor/default/2024-07-01/GoogleMapsCompatible_Level9/{z}/{y}/{x}.jpg', minzoom:0, maxzoom:9, opaque:true
 },
 gebco: {
  title:'GEBCO · батиметрия', group:'relief', preview:'gebco', opacity:88,
  desc:'Глобальная батиметрия и рельеф дна GEBCO с затенением.',
  details:'WMS GEBCO_LATEST. На дату проверки GEBCO_2026 Grid, DOI 10.5285/4f68d5c7-45eb-f999-e063-7086abc036fa. Не для навигации.',
  source:'GEBCO · IHO / IOC', url:'https://www.gebco.net/data-products/gebco-web-services/web-map-service',
  attribution:'<a href="https://www.gebco.net/">GEBCO Compilation Group</a> · GEBCO_LATEST · 10.5285/4f68d5c7-45eb-f999-e063-7086abc036fa',
  urlTemplate:'https://wms.gebco.net/mapserv?request=GetMap&service=WMS&version=1.1.1&layers=GEBCO_LATEST&styles=&format=image/jpeg&transparent=false&srs=EPSG:3857&bbox={bbox-epsg-3857}&width=256&height=256', maxzoom:10, opaque:true
 },
 'noaa-lake-michigan': {
  title:'Озеро Мичиган · изобаты NOAA', group:'relief', preview:'noaa-lake-michigan', opacity:90,
  desc:'Линии равной глубины по батиметрической модели озера Мичиган.',
  details:'NOAA NCCOS Lake Michigan Data Viewer, слой Contours (m). Глубины в метрах. Не для навигации.',
  source:'NOAA NGDC / NOAA GLERL', url:'https://www.ncei.noaa.gov/products/great-lakes-bathymetry',
  attribution:'NOAA NGDC / NOAA GLERL · изобаты озера Мичиган',
  urlTemplate:'https://gis.ngdc.noaa.gov/arcgis/rest/services/nccos/BiogeographicAssessments_NCCOS_LakeMichigan/MapServer/export?bbox={bbox-epsg-3857}&bboxSR=3857&imageSR=3857&size=256,256&format=png32&transparent=true&layers=show:19&f=image',
  minzoom:5,maxzoom:13,bounds:[-89,41,-84,47]
 },
 'noaa-lake-superior': {
  title:'Озеро Верхнее · глубины NOAA', group:'relief', preview:'noaa-lake-superior', opacity:88,
  desc:'Цветовая карта глубин региональной батиметрической модели озера Верхнее.',
  details:'NOAA NCCOS Wisconsin Lake Superior Digital Atlas, слой Regional Bathymetry Model - Depth. Покрытие ограничено данными сервиса. Не для навигации.',
  source:'NOAA GLERL / NOAA NOS / Canadian Hydrographic Service', url:'https://www.ncei.noaa.gov/products/great-lakes-bathymetry',
  attribution:'NOAA GLERL / NOAA NOS / Canadian Hydrographic Service · батиметрия озера Верхнее',
  urlTemplate:'https://gis.ngdc.noaa.gov/arcgis/rest/services/nccos/WisconsinLakeSuperiorDigitalAtlas/MapServer/export?bbox={bbox-epsg-3857}&bboxSR=3857&imageSR=3857&size=256,256&format=png32&transparent=true&layers=show:22&f=image',
  minzoom:5,maxzoom:12,bounds:[-93,46,-84,50]
 },
 emodnet: {
  title:'EMODnet Bathymetry', group:'relief', preview:'emodnet', opacity:88,
  desc:'Детальная батиметрия европейских морей и прилегающих вод.',
  details:'EMODnet Bathymetry WMS, слой emodnet:mean_multicolour. EMODnet Bathymetry Consortium, DTM 2024 · CC BY 4.0. Для 3D-донной поверхности используется числовой слой WCS mean.',
  source:'EMODnet · Европейская комиссия', url:'https://emodnet.ec.europa.eu/en/terms-use-emodnet-online-services-data-and-data-products',
  attribution:'<a href="https://emodnet.ec.europa.eu/">EMODnet Bathymetry Consortium</a> · DTM 2024 · CC BY 4.0',
  urlTemplate:'emodnet-raster://{bbox-epsg-3857}', maxzoom:10
 },
 'jrc-gsw': {
  title:'JRC Global Surface Water', group:'earth', preview:'ocean', opacity:88,
  desc:'Постоянная и сезонная вода 1984–2021: где и как часто была вода.',
  details:'Тайлы occurrence v1.4 (1984–2021, 30 м): насыщенный синий — вода постоянная, бледный — редкая; прозрачные участки — вода не обнаружена. Source: EC JRC/Google, Pekel et al. 2016.',
  source:'EC JRC / Google', url:'https://global-surface-water.appspot.com/',
  attribution:'Source: <a href="https://global-surface-water.appspot.com/">EC JRC/Google</a> · Global Surface Water (Pekel et al. 2016)',
  urlTemplate:'gsw://{z}/{x}/{y}.png', minzoom:0, maxzoom:13
 },
 soilgrids: {
  title:'SoilGrids 2.0 · SOC 0–5 см', group:'earth', preview:'soil', opacity:82,
  desc:'Содержание органического углерода в почве (0–5 см), 250 м, ISRIC.',
  details:'SoilGrids 2.0, слой soc_0-5cm_mean (органический углерод, г/кг; в источнике dg/kg, 10 dg/kg = 1 г/кг), модельные оценки. ISRIC World Soil Information, CC BY 4.0. Тайлы WMS, z0–10.',
  source:'ISRIC World Soil Information', url:'https://www.isric.org/explore/soilgrids',
  attribution:'<a href="https://soilgrids.org/">SoilGrids 2.0</a> · ISRIC World Soil Information · CC BY 4.0',
  urlTemplate:'https://maps.isric.org/mapserv?map=/map/soc.map&SERVICE=WMS&VERSION=1.1.1&REQUEST=GetMap&LAYERS=soc_0-5cm_mean&STYLES=&FORMAT=image/png&TRANSPARENT=true&SRS=EPSG:3857&WIDTH=256&HEIGHT=256&BBOX={bbox-epsg-3857}', maxzoom:10
 },
 macrostrat: {
  title:'Macrostrat · геологическая карта', group:'earth', preview:'geology', opacity:78,
  desc:'Геология мира из сотен региональных карт; цвет — возраст пород.',
  details:'Macrostrat, CC BY 4.0; цитировать Macrostrat и первоисточники. Покрытие неравномерное: США и Европа детальнее. Растр carto до z14, пустые тайлы прозрачны.',
  source:'Macrostrat', url:'https://macrostrat.org/',
  attribution:'<a href="https://macrostrat.org/">Macrostrat</a> и авторы исходных карт · CC BY 4.0',
  urlTemplate:'macrostrat://{z}/{x}/{y}.png', minzoom:0, maxzoom:14
 },
 hydrolakes: {
  title:'HydroLAKES · контуры озёр', group:'earth', preview:'hydrolakes', opacity:82,
  desc:'Контуры 1,43 млн озёр и водохранилищ площадью от 10 га по данным HydroLAKES.',
  details:'HydroLAKES v1.0 (Messager et al., 2016), CC BY 4.0. Показаны береговые линии и заливка; средняя глубина и объём в исходных таблицах — оценки HydroLAKES. Внешний рендер UNEP-WCMC ArcGIS MapServer, без ключа; при недоступности сервиса слой не загрузится.',
  source:'HydroLAKES · HydroSHEDS / UNEP-WCMC', url:'https://www.hydrosheds.org/products/hydrolakes',
  attribution:'<a href="https://www.hydrosheds.org/products/hydrolakes">HydroLAKES</a> · Messager et al. (2016) · McGill / HydroSHEDS · UNEP-WCMC · CC BY 4.0',
  urlTemplate:'https://data-gis.unep-wcmc.org/server/rest/services/Oceanplus/_Global_lake_distribution_of_HydroLAKES_McGill_University/MapServer/export?bbox={bbox-epsg-3857}&bboxSR=3857&imageSR=3857&size=256,256&format=png32&transparent=true&f=image', minzoom:0, maxzoom:14
 },
 etopo: {
  title:'NOAA · рельеф и дно', group:'relief', preview:'relief', opacity:88,
  desc:'Глобальная цветовая отмывка рельефа суши и батиметрии NOAA NCEI.',
  details:'NOAA NCEI DEM Global Mosaic Hillshade. Версия исходных моделей зависит от мозаики. Не для навигации. Тайлы запрашиваются через ArcGIS ImageServer exportImage, z0–10.',
  source:'NOAA NCEI', url:'https://gis.ngdc.noaa.gov/arcgis/rest/services/DEM_mosaics/DEM_global_mosaic_hillshade/ImageServer',
  attribution:'<a href="https://gis.ngdc.noaa.gov/arcgis/rest/services/DEM_mosaics/DEM_global_mosaic_hillshade/ImageServer">NOAA NCEI · DEM Global Mosaic Hillshade</a>',
  urlTemplate:'https://gis.ngdc.noaa.gov/arcgis/rest/services/DEM_mosaics/DEM_global_mosaic_hillshade/ImageServer/exportImage?bbox={bbox-epsg-3857}&bboxSR=3857&imageSR=3857&size=256,256&format=png&transparent=true&f=image', maxzoom:10
 },
 'dwd-icon': {
  title:'DWD ICON · осадки', group:'climate', preview:'chelsa', opacity:82,
  desc:'Глобальный прогноз осадков ICON от немецкой метеослужбы DWD.',
  details:'Deutscher Wetterdienst, CC BY 4.0. WMS-слой Icon_reg025_fd_sl_TOTPREC (текущий доступный срок). Не заменяет официальные предупреждения.',
  source:'Deutscher Wetterdienst', url:'https://www.dwd.de/EN/ourservices/opendata/opendata.html',
  attribution:'<a href="https://www.dwd.de/">DWD ICON</a> · Deutscher Wetterdienst · CC BY 4.0',
  urlTemplate:'https://maps.dwd.de/geoserver/wms?service=WMS&version=1.1.1&request=GetMap&layers=dwd:Icon_reg025_fd_sl_TOTPREC&styles=&format=image/png&transparent=true&srs=EPSG:3857&bbox={bbox-epsg-3857}&width=256&height=256', maxzoom:8
 },
 koppen: {
  title:'Köppen–Geiger · Beck et al.', group:'climate', preview:'koppen', opacity:92,
  desc:'Климатические классы Земли по Beck et al. (1980–2016).',
  details:'Сервис Beck_CurrentKoeppenClimates (ArcGIS Online), CC BY 4.0, Beck et al. 2018. Тайлы z1–7; на крупных масштабах растягиваются. 28 классов.',
  source:'Beck et al. · CC BY 4.0', url:'https://www.gloh2o.org/koppen',
  attribution:'Köppen–Geiger · H. E. Beck et al. (2018) · 10.1038/sdata.2018.214 · CC BY 4.0',
  urlTemplate:'https://tiles.arcgis.com/tiles/nv4hu30QaS73Lf3E/arcgis/rest/services/Beck_CurrentKoeppenClimates/MapServer/tile/{z}/{y}/{x}', minzoom:1, maxzoom:7
 },
 worldpop: {
  title:'WorldPop · население 1 км', group:'society', preview:'population', opacity:80,
  desc:'Оценки численности населения WorldPop (1 км, 2000–2020) цветовой шкалой.',
  details:'WorldPop, University of Southampton, CC BY 4.0. Слой Total Population 1 km через ArcGIS ImageServer. Не использовать для слежки и дискриминации.',
  source:'WorldPop · University of Southampton', url:'https://www.worldpop.org/',
  attribution:'<a href="https://www.worldpop.org/">WorldPop</a> · University of Southampton / Esri · 10.5258/SOTON/WP00647 · CC BY 4.0',
  urlTemplate:'https://worldpop.arcgis.com/arcgis/rest/services/WorldPop_Total_Population_1km/ImageServer/exportImage?bbox={bbox-epsg-3857}&bboxSR=3857&imageSR=3857&size=256,256&format=png&transparent=true&f=image', maxzoom:10
 }
};
const OPEN_VECTORS = {
 ourairports: {
  title:'OurAirports · аэропорты', group:'places', preview:'airports',
  desc:'Аэропорты с регулярным сообщением или кодом IATA из открытого справочника OurAirports.',
  details:'Public domain / Unlicense. Локальный срез (9 263 аэропорта) из CSV OurAirports, собран tools/prepare_airports.py. Справочник, а не оперативная сводка; подписи и статусы рейсов не показываются.',
  source:'OurAirports', url:'https://ourairports.com/data/', attribution:'OurAirports · public domain', kind:'local', src:'data/airports.json'
 },
 'usgs-quakes': {
  title:'USGS Earthquakes · M2.5+', group:'events', preview:'quake',
  desc:'Землетрясения магнитудой 2.5 и выше за последние 7 дней по данным USGS.',
  details:'Живой GeoJSON-фид USGS 2.5_week.geojson, обновляется при включении. Public domain; это не система предупреждения. Размер круга зависит от магнитуды, цвет — от глубины.',
  source:'USGS Earthquake Hazards Program', url:'https://earthquake.usgs.gov/earthquakes/feed/v1.0/geojson.php',
  attribution:'<a href="https://earthquake.usgs.gov/">USGS Earthquake Hazards Program</a> · public domain', kind:'live', src:'https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/2.5_week.geojson'
 },
 globathy: {
  title:'GLOBathy · макс. глубина (оценка)', group:'earth', preview:'globathy',
  desc:'Оценки максимальной глубины для 1,43 млн озёр и водохранилищ; цвет точки — глубина в метрах.',
  details:'Производный слой: точки водоёмов по Pour_long/Pour_lat, цвет — Dmax_use_m из таблицы GLOBathy basic parameters. Это оценка максимальной глубины, а не растровая карта батиметрии; исходные растры GLOBathy (16,7 ГБ, 1,4 млн TIFF) в сборку не входят. Figshare 13402070 указывает CC0 1.0; исходный архив NCAR — CC BY-NC 4.0 (см. LICENSES.md). Khazaei et al., 2022.',
  source:'GLOBathy · Khazaei et al. · Figshare', url:'https://doi.org/10.6084/m9.figshare.13402070',
  attribution:'GLOBathy · Khazaei et al. · 10.6084/m9.figshare.13402070.v1 · Figshare CC0 1.0 / NCAR CC BY-NC 4.0 — права требуют уточнения', kind:'tiles', meta:'globathy.json', tileUrl:'globathy://{z}/{x}/{y}', maxzoom:4
 },
 '3dlakes': {
  title:'3D-LAKES · глубина по A-E (L1)', group:'earth', preview:'3dlakes',
  desc:'510 530 озёр и водохранилищ; цвет точки — перепад высот кривой площадь–высота L1, в метрах.',
  details:'Производный слой из открытых данных 3D-LAKES v3: координаты 3D-LAKES-ST.csv и L1 A-E product.json (Zenodo 15869612, CC BY 4.0). Показан перепад max−min высоты кривой L1; это не полная максимальная глубина и не 3D-растр. Трёхмерные карты батиметрии 3D-LAKES доступны только через Google Earth Engine и в сборку не входят. Huang et al., 2025.',
  source:'3D-LAKES · Huang et al. · Zenodo 15869612', url:'https://zenodo.org/records/15869612',
  attribution:'<a href="https://zenodo.org/records/15869612">3D-LAKES</a> · Huang et al. (2025) · CC BY 4.0', kind:'tiles', meta:'3dlakes.json', tileUrl:'3dlakes://{z}/{x}/{y}', maxzoom:4
 }
};
const OPEN_BLANK_TILE=Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGNgYGBgAAAABQABpfZFQAAAAABJRU5ErkJggg=='),c=>c.charCodeAt(0)).buffer;
if(typeof maplibregl!=='undefined'){
 maplibregl.addProtocol('emodnet-raster',async({url},controller)=>{
  const size=256,pad=3,paddedSize=size+2*pad;
  const bbox=url.slice('emodnet-raster://'.length).split(',').map(Number);
  const [west,south,east,north]=bbox;
  if(bbox.length!==4||!bbox.every(Number.isFinite)||west>=east||south>=north)
   throw Error('Некорректная область EMODnet');
  const dx=(east-west)*pad/size,dy=(north-south)*pad/size;
  const request=new URL('https://ows.emodnet-bathymetry.eu/wms?service=WMS&version=1.1.1&request=GetMap&layers=emodnet:mean_multicolour&styles=&srs=EPSG:3857&bbox=0,0,1,1&width=256&height=256&format=image/png&transparent=true');
  request.searchParams.set('bbox',[west-dx,south-dy,east+dx,north+dy].join(','));
  request.searchParams.set('width',paddedSize);
  request.searchParams.set('height',paddedSize);
  const response=await fetch(request,{signal:controller.signal});
  if(!response.ok)throw Error('EMODnet HTTP '+response.status);
  const bitmap=await createImageBitmap(await response.blob());
  const tile=new OffscreenCanvas(size,size),ctx=tile.getContext('2d');
  try{
   if(bitmap.width!==paddedSize||bitmap.height!==paddedSize)
    throw Error('Некорректный размер тайла EMODnet');
   // Sample beyond the tile boundary and mask the result with the original coast.
   ctx.filter='blur(0.85px)';
   ctx.drawImage(bitmap,-pad,-pad);
   ctx.filter='none';
   ctx.globalCompositeOperation='destination-in';
   ctx.drawImage(bitmap,-pad,-pad);
   return {data:await (await tile.convertToBlob()).arrayBuffer()};
  }finally{bitmap.close()}
 });
 maplibregl.addProtocol('macrostrat',async({url},controller)=>{
  const m=url.match(/^macrostrat:\/\/(\d+)\/(\d+)\/(\d+)\.png$/);
  if(!m)throw Error('Некорректный адрес Macrostrat');
  const [,z,x,y]=m;
  const res=await fetch(`https://tiles.macrostrat.org/carto/${z}/${x}/${y}.png`,{signal:controller.signal});
  if(res.status===404||res.status===410)return {data:OPEN_BLANK_TILE.slice(0)};
  if(!res.ok)throw Error('Macrostrat HTTP '+res.status);
  return {data:await res.arrayBuffer()}
 });
 maplibregl.addProtocol('gsw',async({url},controller)=>{
  const m=url.match(/^gsw:\/\/(\d+)\/(\d+)\/(\d+)\.png$/);
  if(!m)throw Error('Некорректный адрес Global Surface Water');
  const [,z,x,y]=m;
  const res=await fetch(`https://storage.googleapis.com/global-surface-water/tiles2021/occurrence/${z}/${x}/${y}.png`,{signal:controller.signal});
  if(res.status===404||res.status===410)return {data:OPEN_BLANK_TILE.slice(0)};
  if(!res.ok)throw Error('Global Surface Water HTTP '+res.status);
  return {data:await res.arrayBuffer()}
 })
}
// Local compact point tiles for depth estimates. Bundles are loaded only when
// the corresponding layer requests its first tile.
const openLakeBundles=new Map();
function openLakeBundle(id){
 let job=openLakeBundles.get(id);
 if(job)return job;
 const cfg=OPEN_VECTORS[id];
 job=(async()=>{
  const base=new URL('data/lake-depth/',location.href);
  const metaRes=await fetch(new URL(cfg.meta,base),{cache:'force-cache'});
  if(!metaRes.ok)throw Error('HTTP '+metaRes.status);
  const meta=await metaRes.json();
  if(!meta||!meta.tiles||!meta.bin)throw Error('Некорректный указатель тайлов');
  const binRes=await fetch(new URL(meta.bin,base),{cache:'force-cache'});
  if(!binRes.ok)throw Error('HTTP '+binRes.status);
  return {meta,bin:await binRes.arrayBuffer()}
 })().catch(error=>{openLakeBundles.delete(id);throw error});
 openLakeBundles.set(id,job);
 return job
}
async function openLakeTile(id,z,x,y){
 const {meta,bin}=await openLakeBundle(id);
 const loc=meta.tiles[`${z}/${x}/${y}`];
 if(!loc||!Array.isArray(loc)||loc[0]<0||loc[1]<=0||loc[0]+loc[1]>bin.byteLength)return new ArrayBuffer(0);
 const slice=bin.slice(loc[0],loc[0]+loc[1]);
 if(!meta.gzip)return slice;
 if(typeof DecompressionStream==='undefined')throw Error('DecompressionStream недоступен');
 const stream=new Blob([slice]).stream().pipeThrough(new DecompressionStream('gzip'));
 return new Response(stream).arrayBuffer()
}
if(typeof maplibregl!=='undefined'&&typeof DecompressionStream!=='undefined'){
 for(const id of ['globathy','3dlakes']){
  maplibregl.addProtocol(id,async({url})=>{
   const m=url.match(new RegExp('^'+id+':\\/\\/(\\d+)\\/(\\d+)\\/(\\d+)$'));
   if(!m)throw Error('Некорректный адрес слоя глубины');
   return {data:await openLakeTile(id,+m[1],+m[2],+m[3])}
  })
 }
}
function openLakePaint(id){
 const color=id==='globathy'
  ? ['interpolate',['linear'],['get','d'],0,'#d9f0ff',2,'#a8d8f5',5,'#72b9e8',10,'#4295d6',25,'#226fba',50,'#15509a',100,'#0d3675',300,'#071e4a']
  : ['interpolate',['linear'],['get','d'],0,'#d5f5ee',2,'#9fe3d5',5,'#67c9b8',10,'#2fa99a',25,'#12897a',50,'#086b60',100,'#004d40',300,'#002e26'];
 return {
  'circle-radius':['interpolate',['linear'],['zoom'],0,1.4,4,3.8,8,5.2,12,6.5],
  'circle-color':color,'circle-opacity':.86,
  'circle-stroke-color':'#ffffff','circle-stroke-width':.5,'circle-stroke-opacity':.65
 }
}
const openVectorState={data:new Map(),applied:new Map(),loadedAt:new Map(),loading:new Map(),errors:new Set()};
function openVectorSourceId(id){return 'open-'+id}
function openSetVectorData(id,data){
 const source=map.getSource(openVectorSourceId(id));
 if(!source)return;
 const previous=openVectorState.applied.get(id);
 if(previous?.source===source&&previous.data===data)return;
 source.setData(data);openVectorState.applied.set(id,{source,data})
}
function openAddVectorLayers(id){
 const cfg=OPEN_VECTORS[id],source=openVectorSourceId(id);
 if(cfg.kind==='tiles'){
  if(!map.getSource(source))map.addSource(source,{type:'vector',tiles:[cfg.tileUrl],minzoom:0,maxzoom:cfg.maxzoom??4,attribution:cfg.attribution});
  if(!map.getLayer(id))map.addLayer({id,type:'circle',source,'source-layer':'lakes',minzoom:0,maxzoom:24,layout:{visibility:'visible'},paint:openLakePaint(id)},layerBefore(id));
  orderLayer(id);
  return
 }
 if(!map.getSource(source))map.addSource(source,{type:'geojson',data:{type:'FeatureCollection',features:[]},attribution:OPEN_VECTORS[id].attribution});
 if(id==='ourairports'){
  if(!map.getLayer('open-airports'))map.addLayer({id:'open-airports',type:'circle',source,minzoom:2,layout:{visibility:'visible'},paint:{
   'circle-radius':['interpolate',['linear'],['zoom'],2,1.3,6,2.4,10,4.4,14,6],
   'circle-color':'#ffd27a','circle-opacity':.9,'circle-stroke-color':'#1a1d14','circle-stroke-width':.7
  }},layerBefore('open-airports'))
 }else if(id==='usgs-quakes'){
  for(const [key,color] of [['quake-star','#ff6b5a'],['quake-mid','#ffb347'],['quake-deep','#6ab0ff']])if(!map.hasImage(key)){
   const canvas=document.createElement('canvas');canvas.width=canvas.height=64;
   const ctx=canvas.getContext('2d');ctx.beginPath();
   for(let i=0;i<10;i++){const a=i*Math.PI/5-Math.PI/2,r=i%2?13:29;ctx.lineTo(32+r*Math.cos(a),32+r*Math.sin(a))}
   ctx.closePath();ctx.fillStyle=color;ctx.fill();ctx.strokeStyle='#fff';ctx.lineWidth=3;ctx.stroke();
   map.addImage(key,ctx.getImageData(0,0,64,64),{pixelRatio:2})
  }
  if(!map.getLayer('open-quakes'))map.addLayer({id:'open-quakes',type:'symbol',source,layout:{
   'icon-image':['step',['get','depth'],'quake-star',70,'quake-mid',300,'quake-deep'],'icon-allow-overlap':true,'icon-ignore-placement':true,
   'icon-size':['interpolate',['linear'],['get','mag'],2.5,.4,4.5,.65,7,1.05]
  },paint:{'icon-opacity':.95}},layerBefore('open-quakes'))
 }
 orderLayer(id==='ourairports'?'open-airports':'open-quakes')
}
function openRemoveVectorLayers(id){
 const layer=OPEN_VECTORS[id]?.kind==='tiles'?id:id==='ourairports'?'open-airports':'open-quakes',source=openVectorSourceId(id);
 if(map.getLayer(layer))map.removeLayer(layer);
 if(map.getSource(source))map.removeSource(source);
 openVectorState.applied.delete(id);openVectorState.errors.delete(id)
}
function openQuakeGeoJSON(data){
 const features=[];
 for(const f of Array.isArray(data?.features)?data.features:[]){
  const c=f?.geometry?.coordinates,p=f?.properties||{};
  if(!Array.isArray(c)||!Number.isFinite(c[0])||!Number.isFinite(c[1]))continue;
  if(Math.abs(c[0])>180||Math.abs(c[1])>90)continue;
  features.push({type:'Feature',geometry:{type:'Point',coordinates:[c[0],c[1]]},properties:{mag:Number(p.mag)||0,depth:Number(c[2])||0,place:String(p.place||''),time:Number(p.time)||0}})
 }
 return {type:'FeatureCollection',features}
}
function openLoadVector(id,force=false){
 const cfg=OPEN_VECTORS[id],cached=openVectorState.data.get(id);
 if(cached&&!force&&(cfg.kind==='local'||Date.now()-(openVectorState.loadedAt.get(id)||0)<300000))return Promise.resolve(cached);
 if(openVectorState.loading.get(id))return openVectorState.loading.get(id);
 const job=(async()=>{
  const url=cfg.kind==='local'?new URL(cfg.src,location.href).href:cfg.src;
  const res=await fetch(url,{cache:cfg.kind==='local'?'default':'no-store'});
  if(!res.ok)throw Error('HTTP '+res.status);
  let data=await res.json();
  if(id==='usgs-quakes')data=openQuakeGeoJSON(data);
  if(!data||data.type!=='FeatureCollection'||!Array.isArray(data.features))throw Error('Некорректный GeoJSON');
  openVectorState.data.set(id,data);openVectorState.loadedAt.set(id,Date.now());openVectorState.errors.delete(id);
  return data
 })().catch(error=>{
  openVectorState.errors.add(id);
  if(typeof logIssue==='function')logIssue('data','Слой '+cfg.title+': '+error.message,error,{layer:id});
  if(typeof notify==='function')notify(cfg.title+' · не удалось загрузить данные');
  return null
 }).finally(()=>openVectorState.loading.delete(id));
 openVectorState.loading.set(id,job);
 return job
}
function syncOpenVectorLayers(){
 if(typeof map==='undefined'||!map.style?._loaded)return;
 for(const id of Object.keys(OPEN_VECTORS)){
  const on=!!preferences[id];
  if(!on){openRemoveVectorLayers(id);continue}
  if(OPEN_VECTORS[id].kind==='tiles'){openAddVectorLayers(id);continue}
  openAddVectorLayers(id);
  const cached=openVectorState.data.get(id);
  if(cached){openSetVectorData(id,cached);continue}
  if(openVectorState.errors.has(id))continue;
  openLoadVector(id).then(data=>{
   if(!data||!preferences[id]||!map.style?._loaded)return;
   openSetVectorData(id,data)
  })
 }
}
window.addEventListener('online',()=>{
 openVectorState.errors.clear();openVectorState.loadedAt.clear();
 syncOpenVectorLayers()
});
function openLayerAttribution(id){
 return OPEN_RASTERS[id]?.attribution||OPEN_VECTORS[id]?.attribution||''
}
