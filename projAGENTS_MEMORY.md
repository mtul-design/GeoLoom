# Project agent memory

## Project overview

- GeoLoom — настольный атлас Windows: глобус и подложки EOX Sentinel-2 2016, Esri World Imagery и OpenStreetMap, 3D-рельеф Mapzen/Mapterhorn с плоским морем и видимостью глубин, звёздное небо и атмосферные слои, библиотека меток/путей GeoJSON.

## Stack

- .NET 9 WinForms + WebView2, интерфейс на MapLibre GL JS 5.15.0 (локально в `MVP/app/vendor`), без сторонних JS-библиотек.

## Commands

- Сборка и установка рабочей версии из корня: `dotnet publish MVP/desktop/GeoLoom.csproj -c Release -o MVP/GeoLoom`.
- После правок в `MVP/app` синхронизировать файлы с `MVP/GeoLoom/app` (включая `data/sentinel`, `data/sky`) и перезапустить окно; `MVP/app/GeoLoom.cmd` запускает `MVP/GeoLoom/GeoLoom.exe`.
- QA: `MVP/GeoLoom/GeoLoom.exe --qa` или `qa.html` в Edge; успешный заголовок — `Atlas QA Don`.

## Architecture decisions

- Исходники интерфейса лежат в `MVP/app`, публикация копирует их в `MVP/GeoLoom/app`.
- Настройки/слои/вид (`geoOptions`, `geo.layers`, `geoView`) и библиотека (`geo.library.v2`) хранятся в localStorage профиля `%LOCALAPPDATA%/GeoLoom/Desktop` (QA — `DesktopTests`).
- При запуске по умолчанию `startup:'last'` восстанавливает последний вид; тема выбирается только в настройках.
- «Спутник» и «Гибрид»: обзор z0–6 — предустановленные тайлы EOX Sentinel-2 2016 в `MVP/app/data/sentinel/{z}/{x}/{y}.jpg` (5461 тайл, ~31 МБ), слой/источник `overview` (NASA Blue Marble удалён). При zoom > `ONLINE_MIN_ZOOM` (7) подключается онлайн-слой: выше 35 км камеры — EOX Sentinel-2 2016 (до z14, кэш до 500 МБ), ниже 35 км (30–40 км) — Esri World Imagery (до z19, карта ограничена z16); порог по `flatAltitude()`. Полярные шапки за пределами ±85.05° рисует shader-патч `vendor.py` (тёмный север, светлый юг), чтобы крайние тайлы не растягивались. Расширение предустановки: `python MVP/app/tools/preinstall.py --max-zoom 7`.
- Добавлены растровые подложки GGC 250m, GGC 1km, Topo 1km (протокол `nakarte://`, TMS y переворачивается, 404 → прозрачный тайл) и Викимапия (протокол `wikimapia://`, поддомен `i0–i15` по координатам тайла); регистрация в `imagery.js` (`providers`, `raster`, `syncRasterBase`). Покрытие бумажных карт неполное, права не проверены — см. LICENSES.md.
- Навигация: средняя кнопка — орбита вокруг точки под курсором (в `navigation.js` добавлено демпфирование высоты пола рельефа и запасной поворот вокруг текущего вида, чтобы вращение не замирало у земли на склонах); Ctrl+ЛКМ — обзор из текущей точки камеры с захватом указателя: угол 0..360° проходит нативный вид вниз, виртуальное небо до зенита (180°) и зеркальный спуск за ним; в зените азимут плавно разворачивается на 180° вокруг неподвижного глаза. Виртуальное небо рисуют `sky.js`/`atmosphere.js` через `lookSkyBasis()`, канвас MapLibre приподнимается CSS-сдвигом, пока виден горизонт.
- Линии/пути/фигуры: kinds `pin`, `line`, `path`, `circle`, `square`, `pentagon`; у фигур поля `threeD`, `size` (радиус от центра), `height`, `base`, `baseMode` (`terrain`/`sea`), `color`; у линий/путей `color`. Рендер в `library.js` через GeoJSON source `draw` и слои `shape-fill`, `shape-3d` (fill-extrusion), `shape-outline`, `path`, `vertices`, `path-dividers`, `path-labels`, `points`, `handles`; путь получает деления по Haversine.
- Редактирование фигур: `mode` (`line`/`path`/фигуры из `SHAPE_MODES`), `startShapeEdit()`/`stopShapeEdit()` с панелью `shapeEditBar`; вершины/центр тянутся ЛКМ (capture pointerdown, hit-test `shapeHandleAt`, live draw, commit на отпускании). `undoStack` в `library.js` хранит снимки rows/route/mode/selected/editId; Ctrl+Z отменяет черновик, создание, перетаскивание, свойства и удаление.
- Изолинии высот (`contours.js`) видны на `osm`, `osmDark`, `hybrid` при `preferences.contours !== false`; строятся марширующими квадратами по DEM Mapzen/Mapterhorn (`fetchDemTile`) с интервалами 200/100/50/25/10 м по зуму и склейкой в полилинии; GeoJSON-слой `contours` обновляется после `moveend`, `syncContours()` вызывается из `applyImagery()`.
- Natural Earth хранится в `MVP/app/data/*.json` (генерирует `tools/prepare.py`), грузится после первого `idle` с ожиданием неподвижной карты; `land.json` пропускается на `satellite`/`hybrid` и догружается при смене подложки.
- Небо (`sky.js`) инициализируется лениво только при включённом `preferences.space`; текстура `stars8k.jpg` удаляется при выключении, обрабатывается `webglcontextlost`; ориентация звёзд учитывает время UTC и прецессию.
- Изолинии (`contours.js`) считаются в blob Web Worker (пул до 2), кэш тайлов 24 МиБ по ключу `demIndex/z/x/y/step/interval`; одинаковый план `moveend` — no-op; геометрия объединяется в `MultiLineString` по высоте и упрощается ДП 4e-5°; в MapLibre передаётся JSON через Blob URL, событие `contoursupdated`.
- DEM-кэш `demSamples` — LRU 16 МиБ; ошибки `heightmap` переключают провайдеры и повторяются с backoff/online, `preferences.terrain` не сбрасывается; ошибки `bathy` не доходят до `window.onerror`. Плашка курсора в 3D использует `cursorLocation` (один unproject), точный `terrainHit` — для кликов/ПКМ/орбиты.
- IndexedDB-кэш тайлов `geoloom-tiles-xyz` v2 (store `index`) — LRU 500 МБ, touch-on-read, фоновая миграция старых записей, кнопка `#clearCache` в настройках; `warmNearby` продолжает после ошибок и пропускает `sentinelPending`; `online` восстанавливает растры, OSM (`refreshOSM`), изолинии и рельеф.
- `library.js`: `rowMetrics`/`shapeRing`/`rowDrawHash` кэшируют метрики; поиск с debounce 120 мс; источник `draw` использует `promoteId:'id'` и `feature-state` (`selected`/`editing`) вместо `setData`; `draw()` пропускает `setData`, если геометрия и свойства отрисовки не изменились.
- Проверки: `tools/test_startup.py` (версионные маршруты `ui.js*`/`ui.css*`), `tools/test_regressions.py` (DEM-ошибки/online, LRU кэша, feature-state), `tools/perf.py` + `MVP/perf/*.json` (методика замеров). Версии скриптов/стилей подняты до `?v=12` в обоих HTML.
- `desktop/Program.cs` переключает `MemoryUsageTargetLevel` Low/Normal: при сворачивании сразу, при потере фокуса с задержкой 5 с.
- Высокий зум: hillshade и bathy скрываются на `movestart`; небо перерисовывается реже на высоком зуме/3D; `contourTiles()` при pitch>18° берёт до 8 экранно видимых тайлов (7×7 выборка), Worker-пул до 4; legacy IndexedDB v1 без индекса вытесняется лениво в `legacyEvict` (никакой массовой перестройки при старте). Версии `?v=13`.
- Архитектура и границы слоёв описаны в `MVP/ARCHITECTURE.md` (клиент WebGL2 → менеджер тайлов → сеть/API → хранилище); при развитии выделять tile-manager, dem-store/contour-worker, scene-layers, storage постепенно.
- Данные: `demProviders` в `terrain.js` — Mapzen → Mapterhorn → Copernicus GLO-30 (OpenAerialMap Terrarium, attribution Copernicus); в `imagery.js` добавлен растровый оверлей `worldcover` (WMS Terrascope через протокол `worldcover://`, слой ESA WorldCover 2021 CC BY 4.0, `preferences.worldcover/worldcoverOpacity`, чекбокс и ползунок в окне слоёв). Overture PMTiles не подключать — официально только для инспекции; см. LICENSES.md.
- 3D-рельеф: протоколы `dem://` (отрицательные высоты приглушаются до 0 м) и `bathy://` (цвет/прозрачность по глубине), основной DEM Mapzen, резерв Mapterhorn; при активном 3D сохраняется глобус, camera update удерживает камеру над рельефом; привязка курсора/клика/правого меню/точки вращения — итерационный `terrainHit` по DEM, а не плоскость 0 м.
- UI: современные панели «Мои объекты» (слева, переключатель видимости объектов перенесён туда) и «Слои» (восемь подложек, быстрые переключатели OSM и изолиний, отдельное окно настроек). Панель инструментов справа вверху; в ней создание/редактирование, «Весь мир» и замочек блокировки перемещения/зума карты. Настройки приложения и справка — только в меню «Параметры». В настройках раздел «Графика»: пресет `graphicsQuality` (`low`/`medium`/`high`, по умолчанию `medium`) через `graphicsPresets`/`graphicsPreset()` задаёт LOD (`viewLod`), `terrainMesh` (24/48/80), `skyDpr` (1/1.5/2), `zoomTileSize`/`restTileSize` для растров. Настройки вида (3D-рельеф, звёздное небо, облака, статусы, сброс вида) встроены прямо в выпадающее меню «Вид» (`#viewScene`) и продублированы в разделе «Вид» окна настроек; все экземпляры синхронизируются через `[data-scene]`/`[data-scene-status]`. Плашка координат слева внизу показывает высоту курсора и камеры.
- Небо — WebGL-сфера по лучам камеры MapLibre; атмосфера и облака — независимый WebGL-слой atmosphere.js.
- Погода ECMWF Open Data (`weather.js`): в группе «Погода» панели слоёв выбираются `model` (`ifs025`/`ifs01`/`aifs025`) и `step` (`0/6/12/24/48`), последний доступный запуск ищется перебором дат/часов; поля GRIB2 (CCSDS 5.42) качаются по индексу через HTTP Range с `data.ecmwf.int` и декодируются в браузере. Слои: `temp2m,temp850,temp500,temp250` (растровые тайлы через протокол `ecmwf://`), `wind10m,wind850,wind250` (растровая скорость + 2D-canvas частицы `#wind`, активен один ветровой слой). Настройки хранятся в `preferences.weather={model,step,layers}`; постоянного кэша нет, только память сессии.

## Recurring mistakes

- После изменения файлов в `MVP/app` обязательно обновить `MVP/GeoLoom/app` и перезапустить приложение: старый exe/страница не подхватывают новые JS/HTML.
- Не путать стартовый профиль пользователя с тестовым; не закрывать окно пользователя без необходимости.
- При правках `MVP/app` обновлять `MVP/PROGRESS.md`, `MVP/README.md` и `MVP/LICENSES.md`, затем коммитить и пушить в `origin/main`.
