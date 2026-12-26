# 03. Источники данных и протоколы

## Таблица эндпоинтов (строки из `googleearth_pro.dll` / `googleearth.exe`)

| URL / шаблон | Назначение (по строкам и классам) | Дополнительно |
|---|---|---|
| `http://kh.google.com:80/` | основной сервер пакетов Keyhole | 82 358 вхождений URL в файлах кэша; WAL-ключи `EVLL http://kh.google.com:80/AAAAAAAA…=` |
| `http://kh.google.com/` | тот же сервер без порта | строка в DLL |
| `http://kh.google.com/rt/earth` | RockTree (3D-меши/текстуры) | строка в DLL; `geo_globetrotter_proto_rocktree` (`Mesh`, `Texture`, `NodeDataRequest`, `BulkMetadataRequest`, `Copyright`, `NodeKey`, `NodeMetadata`) |
| `http://staging.keyhole.sandbox.google.com/rt/earth` | staging-вариант RockTree | строка в DLL |
| `http://khmdb.google.com:80/?db=tm…` | dbroot (`?db=<токен>`) | 3 856 вхождений URL в кэше; `DBRootUrlBuilder`, `DbRootPart`, `DbRootDeserializer`, `keyhole/tools/dbroot/dbroot_v2.proto` |
| `http://mw1.google.com/mw-earth-vectordb/` | векторная база слоёв | строка в DLL; в кэше — `…/Stars/stars.pb` (8 вхождений) |
| `http://mw1.google.com/mw-weather/clouds/root.kmz` | облачность (KML/KMZ) | строка в DLL |
| `http://mw1.google.com/mw-weather/precipitation/%1.png` | слой осадков | строка в DLL |
| `http://cbk0.google.com/cbk`, `http://cbk0.google.com/cbk?output=earthfile&cb_client=earth&fname=o0_0_0.kmz` | Street View / фото-панорамы | строки в DLL |
| `https://mt3.google.com/mapslt?x=%1&y=%2&z=%3&w=256&h=256&gl=%4&hl=%5&style=68&lyrs=svv\|cb_client:earth…` | Street View тайлы | строка в DLL |
| `https://streetviewpixels-pa.googleapis.com/v1/tile?panoid=%1&zoom=$[level]&x=$[x]&y=$[y]&cb_client=earth&v=4` | Street View тайлы (новый эндпоинт) | строка в DLL |
| `https://www.google.com/earth/rpc/search` | поиск Google Earth | строка в DLL |
| `http://maps.google.com/maps/api/earth/GeocodeService.Search` | геокодирование | строка в DLL |
| `http://maps.google.com/maps/suggest` | подсказки поиска | строка в DLL |
| `http://maps.google.com/maps/api/elevation/` | высоты по точкам (JSON API) | строка в DLL; основной рельеф — terrain-пакеты через `kh.google.com` |
| `https://www.google.com/maps/photometa/v1` | метаданные фото | строка в DLL |
| `https://lh3.ggpht.com/p/%1=x$[x]-y$[y]-z$[level]` | фото/превью | строка в DLL |
| `https://accounts.google.com/o/oauth2/programmatic_auth`, `/o/oauth2/token`, `https://www.googleapis.com/oauth2/v3/token`, `https://www.googleapis.com/auth/*` | OAuth-вход и области доступа (Earth Builder, Maps Engine, Photos/Picasa, userinfo) | строки в DLL; `OauthHttpSigner`, `Oauth2HttpSigner`, `GaiaLogin` |
| `https://www.google.com/accounts/ClientLogin` | легаси-аутентификация | строка в DLL |
| `https://docs.google.com/feeds/default/private/full`, `https://picasaweb.google.com/data/…` | легаси-синхронизация My Maps / Picasa | строки в DLL |
| `http://earth.google.com/reportcrash`, `http://earth.google.com/support/go/crashpc` | отправка crash-отчётов | строки в EXE и DLL; `MinidumpOptions` |
| `http://earth.google.com/`, `https://www.google.com/earth/about/versions/#earth-pro`, `http://www.google.com/help/terms_maps.html` | ссылки справки/лицензий/версий | строки в DLL |
| `http://maps.google.com/mapfiles/kml/…` | иконки KML (pushpin и др.) | строки в DLL |
| `http://www.google.com/intl/%1/privacy/`, `http://www.google.com/intl/en/images/logos/earth_logo.gif` | ссылки в UI | строки в DLL |
| `http://clearinghouse1.fgdc.gov/…`, `http://demo.cubewerx.com/…`, `http://www2.demis.nl/…`, `http://linuxgurrl.agr.ca/…`, `http://www2.dmsolutions.ca/…` | примеры/легаси WMS-серверов | строки в DLL (не подтверждено использованием) |

Поиск по строкам не выявил зашитых названий коммерческих поставщиков снимков (Maxar/DigitalGlobe/Airbus/CNES/Copernicus/GEBCO и т. п.). Найдены только обобщённые/исторические enum-идентификаторы провайдеров: `PROVIDER_US_LANDSAT`, `PROVIDER_CN_MAPABC`, `PROVIDER_GEOCENTRE`, `PROVIDER_GEOX`, `PROVIDER_ANASAT`, а также классы `CopyrightsEntry`, `Provider`, `ProviderTable`, `ProviderStat`, `CachedProviderStat` (`earth::evll`), `geo_globetrotter_proto_rocktree::Copyright/Copyrights/CopyrightRequest`, `QuadtreeLayer`, `DbRootPart`.

Вывод: **атрибуция и список источников динамические** — приходят с сервера в dbroot и в metadata-ответах RockTree, зависят от региона/даты/слоя.

## Внутренние протоколы (строки путей `.proto` в DLL)

- `google3/keyhole/common/proto/quadtreeset.protodevel` — `QuadtreePacket`, `QuadtreePacket_SparseQuadtreeNode`, `QuadtreeNode`, `QuadtreeLayer`, `EarthImageryPacket`;
- `google3/keyhole/common/proto/streaming_imagery.proto` — `QuadtreeImageryDatedTile`, `QuadtreeImageryDates`, `QuadtreeImageryTimedTile`;
- `google3/keyhole/tools/dbroot/dbroot_v2.proto` — `EndSnippetProto_RockTreeDataProto`, `EndSnippetProto_FilmstripConfigProto_AlleycatImageryTypeProto`, `DbRootPart`, `DbRootProtoAdapter`, `DbRootUrlBuilder`;
- `google3/keyhole/blending/proto/terrain.proto` — `TerrainPacketExtraDataProto`, `WaterSurfaceTileProto*`;
- `google3/geo/globetrotter/proto/rocktree.proto` — `Mesh`, `Texture`, `TextureData`, `NodeData`, `NodeDataRequest`, `BulkMetadataRequest`, `ViewportMetadataRequest`, `TileKeyBounds`, `NodeKey`, `NodeMetadata`, `PlanetoidMetadata`, `QualityMeasurements`, `Copyright`, `CopyrightRequest`;
- `google3/keyhole/replica/replica.protodevel` — `ReplicaCollection`, `ReplicaDataPacket`, `ReplicaInstanceSet`, `ReplicaTile`;
- `google3/keyhole/diorama/diorama_streaming.proto` — `DioramaDataPacket`, `DioramaMetadata`, `DioramaQuadset`, `DioramaObject`;
- `keyhole`: `EarthImageryPacket`, `AnimatedShapeDecoder*`, `ShapeDecoder*`, `JpegCommentMessage`, `JpegCommentMessageAcquisitionDate`.

Дополнительные прото-файлы (Google-internal, в основном для фото/поиска/аккаунтов): `geo/photo/proto/*.proto`, `google/protobuf/descriptor.proto`, `third_party/tink/proto/tink.proto`, `security/keymaster/keymaster.proto`, `storage/graph/bfg/proto/*.proto`, `net/proto2/...`.

## Что нового даёт разбор кэша

- `Cache\unified_cache_leveldb_leveldb2\` — LevelDB-база (не Chromium Simple Cache): файлы `.sst`, WAL `*.log`, `MANIFEST-*`, `CURRENT`, `LOCK`, журнал `ldbcache_log.txt` с сообщениями compaction («Compacting 1@0 + 5@1 files», «Generated table #3095: 343 keys, 18000 bytes», «Moved #3095 to level-2…»).
- Записи: ключ содержит строку `EVLL <URL>` (иногда с префиксом `\n` или бинарным заголовком `\x1e\x00\x00\x0c9a<\x83m`), значения — бинарные блоки. В снимке WAL:
  - 156 URL-ключей `kh.google.com` (пакеты);
  - 78 записей метаданных по 24 Б (ключ с префиксом `\nEVLL …`);
  - 77 payload-блоков по 32 792 Б + 1 блок 16 306 Б;
  - 79 записей `cachestatus` по 16 Б (единственный не-URL ключ в WAL).
- В `MANIFEST-003092` и SST-файлах встречаются ключи `http://khmdb.google.com:80/?db=…` (dbroot) — они уже были скомпактированы из WAL в таблицы; в активном WAL их нет.
- Иконки кэшируются отдельно в `Cache\icons\` с именами, производными от URL (`kh.google.com_icons_…png`, часть с `&h=32`).
- Веб-данные QtWebKit — в `Cache\qwebdata\general\data8\<bucket>\<id>.d` (HTML5 localStorage-подобный формат QtWebKit).
- Маркер `CACHE_VERSION_717B_64` (0 байт) и `pro_cookies.dat` (44 Б) лежат в корне `Cache\`.
- Размер `models/` — 0 файлов (дисковый кэш COLLADA-моделей пуст на момент анализа).

## Локальные и пользовательские данные

- `…\LocalLow\Google\GoogleEarth\myplaces.kml` (+ `myplaces.backup.kml`, датированные бэкапы) — пользовательские метки, пути, туры. Содержимое не анализировалось и в отчёт не включалось.
- `HKCU\SOFTWARE\Google\Google Earth Pro` — настройки UI, пути `KMLPath`/`CachePath`, GPU-информация, предупреждения рендера.
- `HKLM\SOFTWARE\Google\Google Earth Pro` — `InstallLocation`, `Version`.
- В кэше `eba98decb2adec9db4.dat` (19 869 Б) в начале данных читается строка `doc.kml`; назначение файла по статике не установлено (вероятно, служебный/индексный файл кэша).

## Команда/параметры, влияющие на данные

Флаги из строк DLL: `-cachepath`, `-kmlpath`, `--disableNetwork`, `--lang`, `--nightlyServer`, `--oauth_url`, `--fullscreen`, `--hidegui`, `--enableRuntimeProfiling`, `--auto_switch_to_ogl`, `--nocrashdetect`, `--hideminidumpdialog`, `-autotest`, `-first`, `-disablemyplaces`, `-novsync`/`--novsync`.
