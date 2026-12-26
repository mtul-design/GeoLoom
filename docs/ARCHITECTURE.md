# Архитектура GeoLoom

Упрощённая структура под настольный атлас Windows (WinForms + WebView2 + локальный MapLibre GL JS 5.15). Схема адаптирована под текущие ограничения проекта: без собственного CDN/бэкенда и сторонних JS-библиотек, с офлайн-данными в `app/data` и публичными онлайн-источниками только по явному выбору пользователя.

```
┌──────────────────────────────────────────────────────────────────────┐
│ 1. КЛИЕНТ · WebGL2 (MapLibre GL JS 5.15, патч через tools/vendor.py) │
│ Камера, глобус, LOD (viewLod), GPU-сцена, слои, UI и библиотека      │
│ atlas.js · navigation.js · imagery.js · osm.js · terrain.js          │
│ contours.js · sky.js · library.js · settings.js · ui.js · index.html │
└───────────────────────────────┬──────────────────────────────────────┘
                                │ map protocols, GeoJSON/Blob URL,
                                │ worker postMessage, feature-state
┌───────────────────────────────▼──────────────────────────────────────┐
│ 2. МЕНЕДЖЕР ТАЙЛОВ И ДАННЫХ                                          │
│ Приоритеты, отмена, декодирование, кэши и фоновые worker'ы           │
│ MapLibre TileManagers + calculateTileZoom/viewLod                    │
│ протоколы: sentinel:// nakarte:// wikimapia:// worldcover://         │
│            dem:// bathy://                                           │
│ декодирование: createImageBitmap + OffscreenCanvas, блоб-Worker      │
│ изолиний (пул до 4), ленивый загрузчик Natural Earth (idle-гейт)      │
│ кэши: reserve 32 снимка · demSamples LRU 16 МиБ · contours LRU 24 МиБ│
│ IndexedDB geoloom-tiles-xyz v2 (LRU 500 МБ, index store, clear)      │
└───────────────────────────────┬──────────────────────────────────────┘
                                │ HTTPS через сетевой стек Chromium
                                │ (HTTP/2–3, диск-кэш WebView2)
┌───────────────────────────────▼──────────────────────────────────────┐
│ 3. СЕТЬ И ВНЕШНИЕ API (без собственного сервера/CDN)                 │
│ EOX Sentinel-2 WMTS · Esri World Imagery · OSM Shortbread v1        │
│ Nakarte (GGC/Topo) · Wikimapia · ESA WorldCover WMS                  │
│ DEM: Mapzen → Mapterhorn → Copernicus GLO-30                         │
│ локально: https://atlas.geoloom.local → app/ (DenyCors),          │
│ геопоиск по places.json без удалённого API; online-восстановление    │
│ OSM/растров/DEM/изолиний; повторы 4/12/30 с и 5/15/30 с для DEM      │
└───────────────────────────────┬──────────────────────────────────────┘
                                │
┌───────────────────────────────▼──────────────────────────────────────┐
│ 4. ХРАНИЛИЩЕ ГЕОДАННЫХ И ПРОФИЛЯ                                     │
│ app/data: EOX z0–6 (5461 JPEG), Natural Earth JSON, icy-bay.bin, │
│ sky/moon, шрифты; data/sentinel, data/sky                               │
│ профиль WebView2: localStorage geo.library.v2, geo.layers,           │
│ geoOptions, geoView; IndexedDB geoloom-tiles-xyz v2 (tiles/meta/index)│
│ журнал событий: IndexedDB geoloom-logs (events, до 20 000 / 8 МБ)     │
│ COG/3D Tiles/PMTiles/PostGIS — точки расширения, сейчас не подключены │
└──────────────────────────────────────────────────────────────────────┘
```

## Соответствие слоям

### 1. Клиент — WebGL2 / MapLibre GL JS

| Ответственность | Где в проекте |
|---|---|
| Карта, стиль, слои, первичная сцена | `app/atlas.js` |
| Камера, глобус/полюса, орбита и Ctrl+ЛКМ | `app/navigation.js` |
| Подложки, протоколы, кэш тайлов, online/retry | `app/imagery.js` |
| Меню команд, каталог слоёв и легенды | `app/menus.js` |
| OSM Shortbread и переключатели деталей | `app/osm.js` |
| 3D-рельеф, DEM/bathy, hillshade, свет | `app/terrain.js` |
| Изолинии (клиентская часть) | `app/contours.js` |
| Небо за картой, атмосфера и облака над картой (WebGL2) | `app/sky.js`, `app/atmosphere.js` |
| Метки, линии, пути, фигуры, редактор | `app/library.js` |
| Настройки, тема и пресеты графики | `app/settings.js` |
| Оболочка WinForms/WebView2 | `desktop//Program.cs` |
| Локальные ассеты и шрифты | `app/data`, `app/fonts`, `vendor/` |

GPU не отключается (`--disable-gpu` запрещён); WebGPU пока не используется — рендер идёт через WebGL2/ANGLE D3D11. MapLibre остаётся пропатченной локальной сборкой, изменения только через `tools/vendor.py`.

### 2. Менеджер тайлов и данных

- **LOD и камера:** `viewLod` выбирает для растров дискретные кольца по радиальной величине `scale = hypot(distance,height)/centerDistance` (1 в центре взгляда): кольца грубеют по порогам `[1.35, 2, 3.2, 5.5, 10]`, тайлы под/за камерой (`scale < minScale*.95`, `minScale` из `tilt`, `fov`) получают −3, при наклоне (`tilt < .9`, `zoomArg >= 12`) малое центральное кольцо `|rho − sinP| < ringNearRho` (`.14/.15/.16`) получает +1 уровень, а при наклоне (`tilt < .62`) базовый уровень снимается на 1 (на малом зуме `zoom < 12` — на 2, где `zoom` — аргумент `zoomArg = камера + log2(512/tileSize)`), верхний уровень ограничен `maxLevel:16`. DEM в `terrain.js` использует плавную `detailLod` с дополнительным штрафом на крутом наклоне (−1, при `zoom < 12` ещё −1). При панорамировании/вращении `ringMoving` опускает внешние кольца на 1 (центральное кольцо остаётся подробным), при зуме (`ringZoom`) уровень следует за масштабом; после `moveend` один `requestAnimationFrame` вызывает `map._update(true)`; `contourTiles()` с экранной выборкой тайлов при наклоне (>18°) и ограничением 8 тайлов.
- **Приоритеты и отмена:** `AbortController` в `fetchDemTile` и `updateContours`, `sentinelPending` против дублей, `warmNearby` после `idle` с низким приоритетом кладёт в RAM-резерв (`reserve` до 32 Sentinel, `hdReserve` до 40 Esri) сначала до 4 уровней родителей видимых тайлов, затем соседей, пропуская уже зарезервированные; `idle` не перезапускает таймер предзагрузки, пока предыдущая не завершена; в режиме «both» при высоте 35–50 км `maybePrewarmEsri` заранее загружает видимые тайлы Esri в `hdReserve` (до 32 за проход); при смене Sentinel↔Esri старый слой остаётся под новым до загрузки нового источника (опрос каждые 120 мс, максимум 8 с); `hd://` обслуживает Esri из резерва или сети; отмена устаревших задач изолиний при новом `moveend`.
- **Декодирование:** `createImageBitmap` + `OffscreenCanvas` для DEM; Terrarium-высоты; bathy-палитра; пул blob-Worker'ов изолиний (до 4) с передачей `ArrayBuffer` и возвратом JSON-строк; Blob URL для `setData` в MapLibre.
- **Кэши (все ограничены):**
  - `reserve` — до 32 спекулятивных JPEG Sentinel в RAM;
  - `demSamples` — LRU 16 МиБ (touch-on-read);
  - `contourCache` — LRU 24 МиБ по ключу `demIndex/z/x/y/step/interval`, повторный тот же план — no-op;
  - IndexedDB `geoloom-tiles-xyz` v2 — лимит 500 МБ, store `index` для LRU-метаданных, touch-on-read, пакетный сброс индекса, ленивое вытеснение старых v1-записей (без блокирующей перестройки при старте), кнопка очистки в настройках;
  - Natural Earth (`cities/borders/lakes/rivers/land`) — JSON, после первого `idle`, `land` не грузится на спутниковых подложках, загрузка ждёт неподвижной карты.
- **Фон при движении:** hillshade и bathy скрываются на `movestart` и возвращаются через 180 мс после последнего `moveend`; под дневной атмосферой звёзды не перерисовываются. При движении число отсчётов атмосферы снижается, через 160 мс покоя восстанавливается.

### 3. Сеть и API

Собственного CDN, API и геопоиск-сервера нет. Клиент ходит напрямую в публичные HTTPS-источники, перечисленные в `docs/LICENSES.md` и диалоге «Источники»:

| Данные | Источник | Реализация |
|---|---|---|
| EOX Sentinel-2 2016 z7–14 | `tiles.maps.eox.at` | `sentinel://` + EOX-кэш |
| Esri World Imagery <35 км | `server.arcgisonline.com` | `imagery.js`, `viewLod` |
| OSM Shortbread v1 | `vector.openstreetmap.org` | `osm.js`, векторный источник |
| GGC/Topo | `tiles.nakarte.me` | `nakarte://`, TMS-y, 404→прозрачный тайл |
| Wikimapia | `i0–i15.wikimapia.org` | `wikimapia://` |
| ESA WorldCover 2021 | `mapproxy.terrascope.be` | `worldcover://` WMS |
| Рельеф | Mapzen → Mapterhorn → Copernicus GLO-30 | `terrain.js`, `dem://`/`bathy://` |

Сетевые ошибки не оставляют вечный баннер: растры повторяются (4/12/30 с), DEM переключает провайдера и повторяется (5/15/30 с и по `online`), OSM пересоздаёт источник по `online`, изолинии пересчитываются. Виртуальный хост `atlas.geoloom.local` обслуживает локальные файлы с `DenyCors`; навигация и сообщения экспорта ограничены `NavigationStarting`/`WebMessageReceived`.

### 4. Хранилище геоданных

- **В поставке:** `app/data/sentinel/{z}/{x}/{y}.jpg` (z0–6, офлайн-обзор), `data/*.json` Natural Earth, `data/icy-bay.bin`, `data/sky/*`, шрифты, локальный MapLibre.
- **Профиль:** `%LOCALAPPDATA%/GeoLoom/Desktop` (QA — `DesktopTests`); ключи `geo.library.v2`, `geo.layers`, `geoOptions`, `geoView` не менять; IndexedDB `geoloom-tiles-xyz`.
- **Расширение (не подключено):** COG — офлайн-растры высот/снимков; 3D Tiles — объёмные модели; PMTiles — локальные тайлы (Overture PMTiles официально только для инспекции, нужны свои тайлы и проверка лицензий); PostGIS — серверная часть, в текущем desktop-контуре отсутствует.

## Правила и инварианты

- Офлайн: Blue Marble/Sentinel z0–6, Natural Earth, небо, Icy Bay, библиотека работают без сети; онлайн-слои не получают обязательных новых зависимостей.
- Новые сторонние JS-библиотеки, CDN и удалённый код не подключать без явного согласования.
- Сохранять `localStorage`-ключи и формат импорта/экспорта GeoJSON.
- После изменений `app/` поднимать `?v=` в `index.html` и `qa.html`, пересобирать/обновлять `GeoLoom/app` для локального запуска, обновлять `docs/PROGRESS.md`/`docs/README.md`/`docs/LICENSES.md`.
- Проверки: `GeoLoom.exe --qa` (Atlas QA Don), `python tools/test_startup.py`, `python tools/test_regressions.py`, замеры `python tools/perf.py`.

## Направление развития модулей

Текущая структура уже повторяет четыре слоя схемы, но часть ответственности лежит в общих файлах. Безопасный порядок выделения:

1. `tile-manager` — вынести из `imagery.js` реестр провайдеров, протоколы, LRU-кэш и очередь записи.
2. `dem-store` / `contour-worker` — отдельный модуль DEM-сэмплов, протоколов `dem://`/`bathy://` и воркер-пула изолиний.
3. `scene-layers` — декларативное описание слоёв и переключение видимости/качества (включая адаптивный LOD для draped-растров на 3D).
4. `storage` — единый слой над localStorage/IndexedDB с версионированием и миграциями.

До выделения этих модулей менять поведение только через существующие точки входа и проверять профилем, чтобы не ломать офлайн-сценарии и совместимость профиля.

### Приближение в режиме «Только Esri»

Под основным слоем находится hdBase, один тайл Esri z0 без подмены на Sentinel. Он закрывает пропуски после первой успешной загрузки. Уровень основной съёмки при зуме определяет esriLod с обычным размером тайла пресета. При наклоне выше 52° на средних масштабах сохраняется детализация в зоне фокуса. Для среднего и высокого качества в этой зоне ограничено снижение разрешения сетки рельефа, на которую переносится снимок. К горизонту разрешение снижается.

Прогноз запрашивает по одному тайлу центра для двух смежных уровней. readHD объединяет запросы протокола, прогноза и фоновой загрузки по z/x/y. Отмена последнего потребителя прерывает fetch. В hdReserve хранится не более 40 буферов до 256 КиБ каждый. Для передачи в MapLibre возвращается копия. Тест python tools/test_esri_zoom.py в Edge измеряет доступность тайла z11 в центре относительно moveend. Отрицательные значения означают готовность до окончания движения. Это проверка уровня данных, не попиксельное измерение резкости.
