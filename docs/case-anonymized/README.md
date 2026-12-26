# Reverse engineering: кейс 7.3.7 (Windows x64)

**Объект:** установленный на этой машине Кейс `7.3.7.1463` (`%PROGRAMFILES%\<Кейс>\client`).
**Дата анализа:** 26.12.2026.
**Метод:** статический анализ подписанных бинарников (PE-заголовки, таблицы импорта, RTTI-имена классов, строковые литералы), конфигов и ресурсов из каталога установки + разбор локального кэша приложения (`LevelDB`-каталог и журнал WAL) и параметров в реестре. Приложение не запускалось, сетевой трафик не перехватывался, дизассемблирование алгоритмов не выполнялось.

Сырые выдержки и доказательства — в [`evidence/`](evidence/). Главные файлы: [01-system.md](evidence/01-system.md), [02-stack.md](evidence/02-stack.md), [03-data-sources.md](evidence/03-data-sources.md), [04-optimization.md](evidence/04-optimization.md), [rtti-classes.txt](evidence/rtti-classes.txt).

---

## Коротко (TL;DR)

1. **Стек:** нативное Windows-приложение на **C++ (MSVC, x64)**. UI и прикладная обвязка — **Qt 5.5.1** (Widgets, Network, WebKit, Quick/QML, Multimedia, SQL и др.). Графика — собственный слой вендора **GfxLayer** (`Gap::Core/Gfx/Sg`, DLL `IGCore/IGGfx/IGSg/...`) поверх **OpenGL** или **OpenGL ES 2.0 через ANGLE → Direct3D 9**. Геоданные — **GDAL 2.4.4 + PROJ**, KML через `libexpat` и `kmlengine/kmldom`, протоколы — **protobuf**, кэш — **LevelDB**, текстуры — **JPEG2000 (Kakadu)**, **Crunch/DXT**, JPEG/PNG/WebP/TIFF, медиа — **FFmpeg 4.x**.
2. **Оптимизация** построена вокруг потоковой квадродеревни (`MapTilePyramid`, `QuadTree`, `QuadtreePacket`), асинхронной тесселяции рельефа, отдельного потокового 3D-меша (`RockTree`, `/rt/scene`), отсечения по пирамиде видимости, прогнозируемой предзагрузки (`PredictiveViewPrefetcher`, `PrefetchView`, `tilePrefetchAhead/Behind`), приоритетной очереди HTTP-запросов, пула потоков (`EnhancedScheduler`) и двухуровневого кэша «память + дисковый LevelDB» с LRU-вытеснением. На GPU: пул текстур (до 128 штук 32–256 px), VBO, мипмапы, аппаратное сжатие текстур, GLSL/GLES-шейдеры, LOD-система SpeedTree.
3. **Данные** приложение берёт с серверов вендора по закрытому протоколу кейса: `meta.example` (dbroot — корневые метаданные, слои, атрибуция, даты), `core.example` (пакеты квадродеревни и ссылки на тайлы; в URL — непрозрачные base64-токены, а не XYZ), `core.example/rt/scene` (RockTree — 3D-меши и текстуры), `vector.example` (векторные слои, погода, звёзды), плюс панорамный сервис, поиск/геокодер, OAuth-сервисы вендора. **Списка поставщиков снимков в бинарнике нет** — атрибуция и метаданные приходят динамически из dbroot/протокола RockTree (`CopyrightsEntry`, `Copyright`, `ProviderTable`).
4. **Кэш на диске:** `%USERPROFILE%\AppData\LocalLow\<Кейс>\Cache\unified_cache_leveldb_leveldb2` — **667 `.sst`-файлов на 1351,2 МБ** (в этом профиле), ключи в форме `EVLL <URL>`. На один URL приходятся отдельная запись метаданных (24 Б) и блоки полезной нагрузки до **32 792 Б** (32 КиБ + служебные байты); журнал WAL `003204.log` — 2,56 МБ. В кэше десятки тысяч URL `core.example` (82 358 вхождений) и тысячи `meta.example` (3 856).
5. **Практический вывод для GeoLoom:** идеи, которые переносимы без копирования закрытого протокола — предзагрузка по прогнозу движения камеры, приоритетная очередь запросов, двухуровневый кэш с бюджетами, раздельные LOD для рельефа/растров/3D-мешей, хранение текстур в сжатом виде. Сам протокол кейса и его URL непрозрачны и серверно-зависимы, для GeoLoom не применимы.

---

## 1. Что анализировалось

| Параметр | Значение |
|---|---|
| Продукт | Кейс, `FileVersion 7.3.7.1463`, вендор |
| Подпись | Authenticode — `Valid` (у `client.exe`, `core.dll`, Qt/IG/GDAL DLL) |
| Разрядность | PE32+ (AMD64), ASLR/NX/High-Entropy VA |
| Основной код | `core.dll` — 40 219 800 байт (38,36 МиБ), секция `.text` 26,16 МиБ |
| Лаунчер | `client.exe` — 2 205 848 байт, импортирует Qt5Core/Qt5Widgets/IGCore/IGUtils, `core.dll` подключён через **delay import** |
| Сборка | метка времени PE: 25.11.2026 21:33 UTC; исходники собирались из ветки `case_7_3_7_branch` (пути `<build>\case_branch\case_7_3_7_branch\...`) |
| Компилятор | MSVC, линкер 14.x, CRT `MSVCP140/VCRUNTIME140` |
| Профиль/кэш | `HKCU\SOFTWARE\<Кейс>`: `currentVersion=7.3.7.1463`, `CachePath=...\AppData\LocalLow\<Кейс>\Cache`, `KMLPath=...\AppData\LocalLow\<Кейс>` |

Полные импорты и статистика — в [evidence/01-system.md](evidence/01-system.md) и [evidence/02-stack.md](evidence/02-stack.md).

---

## 2. Технологический стек

### 2.1 Ядро и UI

- **C++ / MSVC x64.** В `core.dll` — десятки тысяч RTTI-имён пространств `client::evll`, `client::plugin`, `client::geobase`, `client::navigate`, `client::net`, `client::cache`, `client::layer`, `client::app`, `client::render`, `core`, `kmldom/kmlengine`, `leveldb`, `vendor::protobuf_opensource`. Основная логика — в одном большом DLL; EXE — тонкий лаунчер.
- **Qt 5.5.1** (`Qt5Core.dll` 5.5.1.0): `Qt5Widgets`, `Qt5Gui`, `Qt5Network`, `Qt5OpenGL`, `Qt5Qml`, `Qt5Quick`, `Qt5WebKit`, `Qt5WebKitWidgets`, `Qt5Multimedia`, `Qt5Sql`, `Qt5Script`, `Qt5Svg`, `Qt5PrintSupport`, `Qt5WinExtras` и др.
  - UI-диалоги и панели — в основном **Qt Widgets** (в `core.dll` 1826 импортов из `Qt5Widgets.dll`, есть UI-классы `CachePrefsWidget`, `ElevationWidget`, `MemoryDialog`, `RenderWindow`, `LayoutWidget`).
  - Встроенный браузер/HTML-балуны/справка — **QtWebKit** (`QWebPage`, `QWebFrame`, `QWebSettings`); в `res/application.rcc` лежат `about.html`, изображения и локали.
  - QML/Quick-библиотеки присутствуют, `qlocale`/`.qm`-переводы — в `client/lang/*.qm` (например, `ru.qm`). Есть HiDPI-обёртка `client2x.bat` (`QT_DEVICE_PIXEL_RATIO=2`) и `qt.conf` (`Plugins = plugins`, `dpiawareness=1`).
  - Платформенные плагины Qt: `qwindows.dll`, `qdirect2d.dll`, `qoffscreen.dll`, `qminimal.dll`; форматы изображений — `qjpeg`, `qjp2` (JPEG2000), `qdds`, `qwebp`, `qtiff`, `qsvg` и др.

### 2.2 Графика

- **GfxLayer** (условное название) — внутренний графический слой вендора (`Gap::Core`, `Gap::Gfx`, `Gap::Sg`, `Gap::Attrs`, `Gap::Math`): DLL `IGCore.dll`, `IGGfx.dll`, `IGSg.dll`, `IGOpt.dll`, `IGAttrs.dll`, `IGMath.dll`, `IGUtils.dll`, `IGExportCommon.dll`, `gfxext.dll`. В экспортах `IGGfx.dll` — `igVisualContext`, `igTextureAttr`, `igOglVertexArray1_1`, `igCachedTexture`, `igVBOBlock`, `igGfxShaderConstant` и т. п.
- **Два графических backend’а:**
  - `client/gfx/ogl/` — десктопный **OpenGL** (`IGGfx.dll` импортирует `OPENGL32.dll`, `GLU32.dll` — тесселяция полигонов);
  - `client/gfx/ogles20/` — **OpenGL ES 2.0** (`libEGL.dll`, `libGLESv2.dll`); `libGLESv2.dll` импортирует `d3d9.dll`, т. е. это **ANGLE с трансляцией в Direct3D 9**, плюс `d3dcompiler_47.dll`.
  - В UI есть режимы «OpenGL», «DirectX 9 (native)», «OpenGL ES 2.0»; `drivers.ini` содержит правила выбора платформы (`PLATFORM = ogl` / `ogles20`, `forceDX`, проверка `IG_GFX_CAPABILITY_GL2_SHADERS_SUPPORTED`, предупреждение о «Software Emulation»).
- **Шейдеры:** каталог `client/shaders` — GLSL ES-шейдеры `atmosphere.glsles*`, `stars.glsles*`, `watersurface.glsles*`, `hammer_aitoff.glsles*`, `precipitation_double_cone.glsles*`; большая группа шейдеров **SpeedTree** (`stbillboard`, `stbranch`, `stfrond`, `stleafcard`, `stleafmesh` — `.glslesf/.glslesv/.arbfp1/.arbvp1/.ps_2_0/.vs_2_0`), что говорит о SpeedTree-растительности с собственным LOD (`client::evll::STLod`).
- **Настройки качества** (`drivers.ini`): пул текстур (`enableTexturePooling`, `texturePoolCapacity=128`, `texturePoolMinDimension=32`, `texturePoolMaxDimension=256`), освобождение CPU-копии после загрузки в GPU (`discardOriginalTextureImages=true`), аппаратное сжатие текстур (`Render/hardwareTextureCompression=true`), мипмапы, VBO (`enableVertexBufferObjects=true`, но `geometryUsesVBOByDefault=false`), GLSL-шейдеры, параметры `PerformanceQuality` для зданий.

### 2.3 Данные, форматы, сеть, утилиты

| Компонент | Версия / признаки | Назначение |
|---|---|---|
| GDAL + OGR | `gdal204.dll` 2.4.4 (14 МБ), `proj.dll` | импорт/экспорт растров и векторов, перепроецирование, работа с DEM/GeoTIFF |
| libexpat, kmldom/kmlengine | `libexpat.dll` | разбор KML/KMZ |
| protobuf | `vendor::protobuf_opensource` (RTTI + строки .proto) | бинарные протоколы кейса (quadtree, dbroot, terrain, rocktree, replica) |
| LevelDB | `leveldb::Cache`, `ShardedLRUCache`, `TwoLevelIterator`, `client::cache::LdbDiskCache` | дисковый кэш |
| JPEG2000 | Kakadu (`kdu_core`, `kd_core_local`) + Qt-плагин `qjp2.dll` | декодирование JPEG2000-текстур/снимков |
| Crunch | `crunch/inc/crn_decomp.h`, `qdds.dll` | сжатые DXT-текстуры |
| zlib/libjpeg/libpng/libtiff/libwebp, minizip | zlib 1.2.11, Minizip | компрессия, KMZ/zip, изображения |
| FFmpeg | `avcodec-58`, `avformat-58`, `avutil-56`, `swscale-5`, `swresample-3` | видео/аудио для туров и записи фильмов |
| OpenSSL | `libeay32.dll` / `ssleay32.dll` 1.0.2u | TLS/криптография |
| ICU | `icudt54/icuin54/icuuc54` 54.1 | Unicode/локализация |
| Expat/EXIF/GPS | `ge_exif.dll`, `gpsbabel.exe` | EXIF-фото, импорт GPS-треков |
| QtNetwork | `QNetworkAccessManager`, `QtHttpConnectionFactory`, `QtHttpNetworkAccessManager` | HTTP-транспорт; поверх — собственные `HttpConnection`, `HttpRequestPriorityQueue`, `ConnectionCache`, `OAuth`-подписанты |

Строки `telemetry.example`, `update.example`, `support.example/reportcrash` и класс `MinidumpOptions` указывают на краш-репортинг и сервис обновлений; отдельных сервисов в каталоге `client` нет, кроме `repair_tool.exe`.

Подробная карта импортов и DLL — в [evidence/02-stack.md](evidence/02-stack.md).

---

## 3. Как реализована оптимизация

Ниже — реконструкция по именам классов RTTI, строкам конфигурации и наблюдаемому формату кэша. Имена классов доказывают наличие подсистемы; конкретные пороги и численные значения большинства параметров в статике не извлекались (для этого нужно дизассемблирование).

### 3.1 Потоковый LOD на квадродереве (главный механизм)

- Поверхность модели глобуса описана **пирамидой тайлов** `MapTilePyramid` (`client::geobase`) и **квадродеревом** `QuadTree`, `QuadNode`, `QuadTreePath`, `QuadTreeOptions`, `CachedQuadTree`, `LocalQuadTree`, `LocalQuadTreeIntersector`, `CollectDrawableQnHandler`, `GetMaxQuadTreeLevelForDrawableVisitor`, `QuadNodeHandler`, `QuadNodeVisitorReadWriteInterface`.
- По сети приходят **пакеты квадродерева** (`core::QuadtreePacket`, `QuadtreePacket_SparseQuadtreeNode`, `QuadtreeLayer`, `QuadtreeNode`, `QuadtreeImageryDatedTile`, `QuadtreeImageryDates`, `QuadtreeImageryTimedTile`), а не отдельные XYZ-тайлы. Клиент запрашивает пакеты по мере того, как узел попадает в поле зрения, и уже из пакета узнаёт, какие дочерние узлы/слои/даты доступны. Это видно по прото-схемам `repo/core/common/proto/quadtreeset.protodevel` и `streaming_imagery.proto`.
- «Разреженность» узлов (`SparseQuadtreeNode`) и отдельные типы записей кэша (`QuadTreeCacheNodeType`, `ProtoBufferQuadTreeCacheNodeType`, `ProtoTextureTileCacheNodeType`, `BaseTextureTileCacheNodeType`, `DioramaPacketCacheNodeType`, `DrawableCacheNodeType`, `TerrainCacheNodeType`, `ReplicaDataCacheNodeType`, `GigaTileCacheEntry`, `RockMetadataEntry`, `DbRootPart`, `CopyrightsEntry`, `StarsEntry`, `CubeMeshEntry`, `PlanetoidMetadataEntry`) показывают, что в одном кэше лежат разнородные данные, но с единым ключом и жизненным циклом.
- В URL тайлов нет привычных `z/x/y`: в кэше видны токены вида `http://core.example/AAAAAAAA...=`. За сборку URL отвечают `DbRootUrlBuilder`, `GigaTileUrlBuilder`, `RockNodeUrlBuilder`, `TimestampUrlBuilder`, `FreeFunctionUrlBuilder`, `JsProtoUrlSerializer` — т. е. сервер (через dbroot и токены) сам определяет, какой канал/дату/уровень отдать.

### 3.2 Рельеф, 3D-здания и 3D-снимки

- **Рельеф:** `TerrainManager`, `TerrainMesh`, `TerrainOptions`, `FetchQnTerrainHandler`, `TerrainPacketExtraDataProto` (`core/blending/proto/terrain.proto`), `GETerrainFanManager`/`TerrainFanManager`/`FanInfo` — «веерная» тесселяция вокруг камеры; `Default/Fan/Spherical/UniformSurfaceTessellator` + `AsyncTessellationJob` — тесселяция вынесена в асинхронные задачи; `TerrainElevationChangeHandler` перестраивает геометрию при уточнении высот. `StrataMesh` (`StrataDetails`-подобные слои) — послойная геометрия рельефа.
- **Современное 3D-изображение (фотограмметрия):** `RockTree`, `RockNode`, `RockTreePath`, `RockTreeExplorer`, `RockTreeObserver`, `RockTreeOptions`, `RockNodeFactory`, `RockMetadataEntry`, `RockNodeUrlBuilder`, `QuadtreeOptions`. Прото-схема `repo/geo/globetrotter/proto/rocktree.proto`: `NodeKey`, `NodeDataRequest`, `BulkMetadataRequest`, `Mesh`, `Texture`, `TextureData`, `NodeMetadata`, `TileKeyBounds`, `Copyright`. Эндпоинт — `http://core.example/rt/scene`. В UI есть переключатель «Use 3D Imagery (disable to use legacy 3D buildings)».
- **Legacy 3D-здания:** `DioramaManager`, `DioramaPacket`, `DioramaQuadSet`, `DioramaBudgeter` (в строках — `DioramaBudgeter report at frame ...`, `calcDioramaMinLod`), `DioramaOptions`, `PerformanceQualityOptions`, `buildingScalingPower`, `maxNumBuildings`, `maxBuildingPerfScore`. В `drivers.ini` — `PerformanceQuality/minNumBuildings=50`, `maxNumBuildings=150`, `minBuildingPerfScore=0.5`, `maxBuildingPerfScore=2.0`, `buildingScalingPower=1`. Управление — `client::evll::DioramaBudgeter`, т. е. бюджет на здания на кадр.
- **GigaTile / GigaTex / Replica:** `GigaTile`, `GigaTexture`/`GigaTex`, `GigaMipLevel`, `GigaTileCacheAdapter`, `GigaTileDeserializer`, `GigaTileWriteJob`, `GigaTileUrlBuilder`, `ImageTilePriorityQueue<GigaTile>`, `ReplicaManager`, `ReplicaTile`, `ReplicaInstanceSet`, `ReplicaDecoder`, `StreamedModelDecoder`, `streaming` — отдельный конвейер для больших потоковых текстур/моделей с собственным приоритетным рядом и кэшем; `Replica`-прото — `core/replica/replica.protodevel`.

### 3.3 Отсечение (culling) и выбор уровня детализации

- `SurfaceCuller`, `PolarSurfaceCuller` (`client::math`), `CullRect`, `CullRegion`, `FrustumSurfaceMotion`, `ICullingBoxRestrictor`, `ClippingPlanesCalculator`, `FilterByViewport`, `LodCulled`, `GetMaxQuadTreeLevelForDrawableVisitor`, `LocalQuadTreeIntersector`.
- `DrawableVisitorInterface`/`DrawableVisitorDefault`/`CollectDrawableQnHandler` обходят дерево и отбирают drawable для кадра; `maxDrawable`/`maxDrawableCount` ограничивают количество объектов; `STLod` — LOD для SpeedTree-растительности.
- В `shaders/` — отдельные шейдеры с вариантами «LOD Fade, No Atmosphere Shader», «LOD Fade, Sun On, No Atmosphere Shader» (строки в бинарнике) — плавное затухание при смене LOD.

### 3.4 Предзагрузка и приоритизация сети

- **Прогнозируемая предзагрузка:** `PredictiveViewPrefetcher`, `PrefetchView`, `PrefetchObserver`, `PrefetchedIcon`, ключи конфигурации `predictivePrefetchEnable`, `predictivePrefetchTimeSecs`, `predictivePrefetchVisualize`, `tilePrefetchAhead`, `tilePrefetchBehind`, `MetaDataPrefetchDepth`, строки `high priority prefetch LOD`, `low priority prefetch LOD`. Вспомогательные `DeadReckoningCameraPredictor`, `CylinderSurfaceMotion` — предсказание положения камеры по инерции/движению.
- **Очереди и управление пропускной способностью:** `HttpRequestPriorityQueue`, `NetLoader`, `CompleteRequestQueue`, `NetRequestArray`, `PendingRequestForwarder`, `BandwidthAdjuster`, `ConnectionCache`, `AsyncFetchJob`, `RequestDoneJob`; ключи `maxHttpThreads`, `maxRequestsPerQuery`, `maxRequestsBacklog`, `maxRequestsCompaction`, `force_max_requests_per_query`, `RetryTimer`, `FetchErrorHandler` («failed fetch, retry in %f»), `autoOfflineFromTooMany404`.
- `PrefetchViewHandle`/`PrefetchObserver` — события о готовности предзагрузки; `IStreamingProgress`/`NativeGetStreamingPercentMsg`/`StreamDisplay` — прогресс потоковой загрузки для UI.
- `Autopia*` (`AutopiaContext`, `AutopiaNotifier`, `AutopiaImageryTimeout`, `AutopiaSpatialOptions`) — отдельный потоковый контур для панорам.

### 3.5 Планировщик и многопоточность

- `EnhancedScheduler` (`client`) с вариантами исполнителей: `WorkerThreadRunner`, `DiskWriteThreadRunner`, `PseudoMainThreadRunner`, пул `JobPool`, `JobInfo`, `IJobAddedObserver`; `NotifyingScheduler`, `JobSchedulerContext`.
- Задачи: `AbstractJob`, `AsyncJob`, `AsyncThreadHandler`, `TimedJobManager`, `IntervalJobHandle`, `MainThreadJobExecutor`, `ImmediateJobScheduler`, `AsyncWriterJob`, `DiskWriteJob`, `EntryReadJob`, `GigaTileWriteJob`, `BuildInstanceSetJob`, `GlyphAtomDestroyerJob`, `FinishKmzJob`, `UnzipJob`, `InvokeCallbackJob`, `AsyncTessellationJob`, `DecodeFilter`, `ImageEncodingPool`, `VideoEncodingThread`.
- Насчёт памяти: `MemoryManager`, `MemoryPool`, `CellManagerPool`, `GfxHeap`, `GAP::Core::igMallocMemoryPool`, `igMemoryPool`. В `core.dll` есть отладочные `MemoryBarGraph`, `MemoryDialog`, `MemoryBarGraphOptions` — встроенная диагностика потребления памяти.

### 3.6 Кэш: память + диск

- **Память:** `MemoryCacheOptions`, `Cache`, `CacheNode`, `CacheKey`, `CacheMainReferent`, `CacheLoader`, `DrawableDataCache`, `ImageCacheEntry`/`ImageCacheEntry` (`client::geobase`), параметры `maxReleasableMemCacheEntries`, `maxTextureMemorySizeInMb`, `maxQuadNode`, `maxDrawable`, `enableTextureCRCCache`, `QPixmapCache::setCacheLimit` (импорт).
- **Диск:** `client::cache::LdbDiskCache`, `LdbCacheStats`, `LdbLogger`, `IDiskCache`, `IGEDiskCache`, `GEWrapIDiskCache`, `FileResourceCache`, `MemMapCache`, `DiskWriteJob`, `ReadJob`, `ReclaimJob`, `LruCleaner`, `ReclaimStrategy`, `CacheCompactionSettingGroup`. LevelDB-компоненты (`leveldb::Cache`, `ShardedLRUCache`, `TwoLevelIterator`) вкомпилированы в ядро.
- **Ограничения в UI (строки `core.dll`):**
  - «Maximum memory cache size is dependent on the amount of physical memory installed on this system. Disk cache size may be up to 2048MB. Changes will take effect next time the application is started.»;
  - «Memory cache cannot exceed 5 times the disk cache size (%1 megabytes)»;
  - «Disk cache cannot exceed %1 megabytes», «Memory cache cannot exceed %1 megabytes»;
  - есть кнопки «Clear memory cache» / «Clear disk cache», отображение «%.1lf MB cache size».
- **Наблюдаемая раскладка на диске (этот профиль):**
  - `…\AppData\LocalLow\<Кейс>\Cache\unified_cache_leveldb_leveldb2`: 667 файлов `.sst` (1351,2 МБ; средний ~2 МБ), `003204.log` (2,56 МБ WAL), `MANIFEST-003092`, `CURRENT`, `LOCK`, `ldbcache_log.txt`;
  - `Cache\CACHE_VERSION_717B_64` (маркер версии формата), `pro_cookies.dat`, `eba98decb2adec9db4.dat` (19,9 КБ; в начале читается строка `doc.kml`), `Cache\icons` (17 иконок с именами вида `core.example_icons_…png`), `Cache\qwebdata` (4 файла QtWebKit-хранилища);
  - KML-пользователя: `…\<Кейс>\myplaces.kml` и бэкапы `myplaces.backup*.kml`.
- **Формат записей в WAL (`003204.log`):** 235 put-записей в снимке; ключи — `EVLL http://core.example/<token>` (156 шт., из них 78 метаданных по 24 байта и 78 блоков данных) и `cachestatus` (79 записей по 16 байт). Размеры значений: 32 792 байта (77 шт., полезная нагрузка), 16 306 байт (1), 24 байта (78, метаданные), 16 байт (79, `cachestatus`). Т. е. потоковые объекты режутся на блоки ~32 КиБ + служебный заголовок; в SST-файлах встречаются 82 358 вхождений URL `core.example` и 3 856 — `meta.example` (счёт по вхождениям строк в файлах кэша, не по уникальным ключам).
- **Сжатое хранение текстур:** строка `Could not convert JPEG image in disk cache to compressed format.`, `qdds.dll`, `crn_decomp.h` и `[Texture disk cache]` указывают на конвертацию кэшированных JPEG в GPU-сжатый формат (DXT/Crunch) на диске.

### 3.7 Форматы и протоколы

- protobuf-схемы, зашитые в бинарник (строки путей): `core/common/proto/quadtreeset.protodevel`, `core/common/proto/streaming_imagery.proto`, `core/tools/dbroot/dbroot_v2.proto`, `core/blending/proto/terrain.proto`, `geo/globetrotter/proto/rocktree.proto`, `core/replica/replica.protodevel`, `core/diorama/diorama_streaming.proto`.
- Импортозамещающие форматы: KMZ (zip + KML), JPEG2000 для тайлов/текстур (Kakadu), DDS/Crunch, JPEG/PNG/WebP/TIFF, HGT/DEM через GDAL, видео/аудио через FFmpeg.
- Промежуточный формат ассетов/сцен — `.igb` (`igIGBFile`), оптимизация оффлайн-сцен: `PCOptimizations.ini` (генератор `sgFinalizer`) с оптимизациями `igRemoveNames` и `igCreateBoundingBoxes` (`hierarchyCheck`, `optimize`, `removeOldVolumes`, `createNewVolumes`).

### 3.8 Профилирование и диагностика

- `FrameProfiler`, `StutterRecorder`, `SceneResolutionRecorder`, `AbstractPerfMetric`, `TimeMetric`, `CountMetric`, `JobStatsAggregator`/`JobHistogramStats`, `CsiLogServer`, `--enableRuntimeProfiling`, `--auto_switch_to_ogl`, `--novsync`/`-novsync`, `Render/vsync`, `RenderThrottle`, `RenderTimer`, `FrameSchedulerTime`, `scheduleRepaint()`. В `drivers.ini` — `Render/useSimplifiedWaterShader=false`, `Render/antialiasing`, `AnisotropicFiltering`, `enableMipMaps`, `textureCompressionMinSize`.
- В реестре приложения хранятся `gfxVendor`, `gfxChipset`, `gfxDriver`, `gfxDriverDate`, `gfxCardMemoryInMB` (на этой машине 8371 МБ) и флаги `renderWarning-DXforceOGL`, `renderWarning-DXunknownCard`, `renderWarning-DXvisCtxFailed` — приложение запоминает проблемы совместимости GPU/драйвера.
- В логах LevelDB (`ldbcache_log.txt`) видны compaction/GC: «Compacting 1@0 + 5@1 files», «Generated table #…», «Delete type=…», «Moved #… to level-…» — штатный фоновый процесс LevelDB.

### 3.9 Итог по оптимизации

Кейс — это классический **потоковый многомасштабный рендерер**: сервер отдаёт разреженное квадродерево описаний, клиент по камере выбирает нужные узлы, ставит запросы в приоритетную очередь, предзагружает соседние области по прогнозу движения, кэширует всё в память и LevelDB, отсекает невидимое и снижает детализацию вдали/на периферии, а GPU-слой (GfxLayer) держит пул текстур, мипмапы, VBO и аппаратное сжатие. Всё это сделано на нативном C++ без WebGL/браузерного рендера; QtWebKit отвечает только за HTML-контент (балуны, справка, встроенный браузер).

---

## 4. Откуда приложение берёт данные

### 4.1 Сетевые источники

| Источник / URL | Что отдаёт | Подтверждение |
|---|---|---|
| `meta.example/?db=<token>` | **dbroot** — корневые метаданные: описание слоёв, провайдеры/копирайты, иконки, конфигурация 3D-снимков и исторических дат | 3 856 вхождений в файлах кэша, `DBRootUrlBuilder`/`DbRootPart`, строки `core/tools/dbroot/dbroot_v2.proto` |
| `core.example/<token>` | **пакеты квадродерева и данные тайлов** (снимки/текстуры/ссылки); токен непрозрачен | 82 358 вхождений в кэше; WAL-записи `EVLL http://core.example/AAAAAAAA…=`; `QuadtreePacket`, `ImageryPacket`, `GigaTile`, `QuadtreeImageryDatedTile` |
| `core.example/rt/scene` | **RockTree** — потоковый 3D-меш и текстуры (3D-изображение/фотограмметрия) | строки `http://core.example/rt/scene`, `http://staging.core.example/rt/scene`, `RockTree`, `rocktree.proto` (`Mesh`, `Texture`, `NodeDataRequest`, `BulkMetadataRequest`) |
| `vector.example/vectordb/` | векторная база слоёв (места, границы, достопримечательности и т. п.); в кэше — `…/Stars/stars.pb` для режима Sky | строки в DLL; 8 вхождений `Stars/stars.pb` в кэше; `core/…` векторные слои |
| `vector.example/weather/clouds/root.kmz`, `…/precipitation/%1.png` | облака и осадки | строки в DLL |
| `pano.example/cbk?output=scenefile…`, `tiles.example/mapslt?…lyrs=svv…`, `pano-tiles.example/v1/tile?panoid=…` | панорамы / фото-сферы | строки в DLL, `Autopia*`, `Panorama*` классы |
| `portal.example/rpc/search`, `maps.example/maps/api/geo/GeocodeService.Search`, `maps.example/maps/suggest` | поиск, геокодирование, подсказки | строки в DLL |
| `maps.example/maps/api/elevation/` | высоты (для точечных запросов/измерений; основной рельеф — из тайлов terrain через `core.example`) | строка в DLL |
| `maps.example/photometa/v1`, `photos.example` | метаданные фото, фото-слои | строки в DLL |
| `auth.example/o/oauth2/*`, `api.example/oauth2/v3/token`, `…/auth/*` | вход в аккаунт вендора, OAuth-токены | строки в DLL, `OauthHttpSigner`, `AuthLogin`, `AuthCache` |
| `support.example/reportcrash`, `update.example`, `telemetry.example`, `metrics.example` | отчёты о падениях/телеметрия, обновления, метрики | строки в EXE/DLL |
| `support.example/`, `portal.example/about/versions/`, `example/help/terms_maps.html` | ссылки справки/лицензий/версий | строки в DLL |

Часть URL — легаси (фото-сервис/документы вендора/ClientLogin, старые WMS-примеры) и в 7.3.7 может не использоваться; в таблице отдельно указано, что подтверждено кэшем, а что только строкой в бинарнике.

### 4.2 Как устроен обмен

- Сначала запрашивается **dbroot** с `meta.example` — это «корень» с описанием всех слоёв и токенов; клиент хранит его частями (`DbRootPart`, `DbRootDeserializer`, `DbRootProtoAdapter`).
- Далее по `core.example` запрашиваются **пакеты квадродерева**: в них лежат разреженные узлы, ссылки на дочерние области, даты съёмки (Time Machine: `QuadtreeImageryDatedTile`, `QuadtreeImageryDates`, `TimeMachineDatabase`) и ссылки на тайлы. Реальные изображения/меши приходят либо в этих же ответах, либо отдельными запросами (GigaTile, Replica, RockTree).
- **Атрибуция и поставщики** не зашиты в бинарник: в нём есть только общие перечисления (`PROVIDER_US_LANDSAT`, `PROVIDER_CN_MAPABC`, `PROVIDER_GEOCENTRE` и т. п. — исторические идентификаторы) и механизм `CopyrightsEntry` / `ProviderTable` / `Copyright` (rocktree). Конкретные правообладатели снимков (перечень зависит от региона и даты) приходят с сервера в dbroot. Поиск по строкам DLL не нашёл зашитых названий поставщиков.
- **Локальные данные:** пользовательские метки/пути — `…\LocalLow\<Кейс>\myplaces.kml` (+ бэкапы), настройки — реестр `HKCU\SOFTWARE\<Кейс>`, установка — `HKLM\SOFTWARE\<Кейс>` (`Version=7.3.7.1463`). В кэше также есть `icons/` (иконки, скачанные с `core.example/icons/...`), `qwebdata/` (локальное хранилище QtWebKit), `pro_cookies.dat`, маркер `CACHE_VERSION_717B_64`.
- Ключи кэша — `EVLL <URL>` с префиксами (в WAL видны `\nEVLL …` — 24-байтные метаданные, `\x1e…EVLL …` — блоки данных). Приложение не использует публичный XYZ-протокол; поэтому просто «подсмотреть URL тайла» нельзя — нужна расшифровка/эмуляция токенов.

Полные выдержки — в [evidence/03-data-sources.md](evidence/03-data-sources.md).

### 4.3 Пути и параметры запуска

- Установка: `%PROGRAMFILES%\<Кейс>\client\`.
- Профиль: `%USERPROFILE%\AppData\LocalLow\<Кейс>\` (`Cache\`, `myplaces.kml`, бэкапы).
- Реестр: `HKCU\SOFTWARE\<Кейс>`, `HKLM\SOFTWARE\<Кейс>`.
- Флаги командной строки (строки DLL): `--lang`, `-cachepath`, `-kmlpath`, `--disableNetwork`, `--fullscreen`, `--hidegui`, `--enableRuntimeProfiling`, `--auto_switch_to_ogl`, `--nightlyServer`, `--oauth_url`, `--nocrashdetect`, `--hideminidumpdialog`, `-autotest`, `-first`, `-disablemyplaces`, `-novsync`/`--novsync`.

---

## 5. Что из этого применимо к GeoLoom

| Приём кейса | Что уже есть в GeoLoom | Что можно взять |
|---|---|---|
| Прогноз движения камеры и предзагрузка (`PredictiveViewPrefetcher`, `tilePrefetchAhead/Behind`) | `warmNearby` после `idle`, `maybePrewarmEsri`, кольцевой `viewLod` | предзагрузка соседних/родительских тайлов по направлению движения камеры, а не только вокруг центра |
| Приоритетная очередь запросов + `BandwidthAdjuster` | последовательные `fetch` из JS | приоритеты: центральные тайлы → периферия → предзагрузка; адаптация к медленной сети |
| Раздельные деревья LOD для растров, рельефа, 3D-мешей | `viewLod` для растров, `detailLod` для DEM, изолинии в Worker | независимые приоритеты/бюджеты для DEM и растров при наклоне; асинхронная тесселяция в Worker |
| Двухуровневый кэш «память + диск» с LRU и бюджетом | IndexedDB `geoloom-tiles-xyz`, `hdReserve`, `reserve` | явный общий бюджет памяти/диска, отдельные резервы под текущий вид и предзагрузку |
| Хранение текстур в сжатом GPU-формате | JPEG/WebP/PNG в кэше | для офлайн-режима можно хранить сжатые текстуры/миниатюры |
| `QuadtreeImageryDatedTile` / Time Machine | нет | дата-ориентированные метаданные тайлов, если появится историческая подложка |
| Закрытый протокол кейса, токены, серверный dbroot | открытые провайдеры (EOX, Esri, OSM, Mapzen/Mapterhorn, ECMWF) | не копировать: токены и серверные эндпоинты непубличны и могут нарушать условия использования |

---

## 6. Ограничения анализа и как перепроверить

- **Что не делалось:** запуск приложения и перехват сетевых запросов (Wireshark/прокси), дизассемблирование/декомпиляция (`IDA`/`Ghidra`/`radare2` не установлены), измерение FPS/трафика, декодирование содержимого dbroot и тайлов из кэша. Поэтому числа порогов (сколько тайлов вперёд, размеры памяти по умолчанию, лимиты потоков) не приводятся — в отчёте только наблюдаемые имена, ключи и факты.
- **Кэш-статистика** снята на одном профиле 26.12.2026 (последние записи в кэше — 16:24–16:25 локального времени); количество вхождений URL в файлах кэша может отличаться от числа уникальных ключей.
- **Подпись** проверяется командами:
  ```powershell
  (Get-Item '%PROGRAMFILES%\<Кейс>\client\client.exe').VersionInfo.FileVersion
  (Get-AuthenticodeSignature '%PROGRAMFILES%\<Кейс>\client\client.exe').Status
  ```
- **Строки и RTTI** извлекаются регулярками по `core.dll` (ASCII + UTF-16LE) и фильтрацией `. ?AV...@@`; скрипты и промежуточные выгрузки лежат во временной папке анализа, в репозиторий включены только выдержки и полный список RTTI-классов [evidence/rtti-classes.txt](evidence/rtti-classes.txt) (25 КБ).
- **Правовая рамка:** анализ локально установленного ПО для исследования совместимости и производительности; никакие серверные данные не скачивались, ключи/токены/личные данные из профиля в отчёт не включены.

---

## 7. Состав папки

- `README.md` — этот отчёт.
- `evidence/01-system.md` — версия, подпись, PE-заголовки, реестр, статистика кэша.
- `evidence/02-stack.md` — библиотеки, импорты, стек графики и UI.
- `evidence/03-data-sources.md` — эндпоинты, формат кэша, протоколы, атрибуция.
- `evidence/04-optimization.md` — RTTI-классы по подсистемам, конфиги `drivers.ini`/`PCOptimizations.ini`, шейдеры.
- `evidence/rtti-classes.txt` — полные списки RTTI-классов по пространствам имён `client::*`, `core`, `kmldom`.
