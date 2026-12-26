# 03. Источники данных и протоколы

## Таблица эндпоинтов (строки из `core.dll` / `client.exe`)

| URL / шаблон | Назначение (по строкам и классам) | Дополнительно |
|---|---|---|
| `http://core.example:80/` | основной сервер пакетов кейса | 82 358 вхождений URL в файлах кэша; WAL-ключи `EVLL http://core.example/AAAAAAAA…=` |
| `http://core.example/` | тот же сервер без порта | строка в DLL |
| `http://core.example/rt/scene` | RockTree (3D-меши/текстуры) | строка в DLL; `geo_globetrotter_proto_rocktree` (`Mesh`, `Texture`, `NodeDataRequest`, `BulkMetadataRequest`, `Copyright`, `NodeKey`, `NodeMetadata`) |
| `http://staging.core.example/rt/scene` | staging-вариант RockTree | строка в DLL |
| `http://meta.example/?db=tm…` | dbroot (`?db=<токен>`) | 3 856 вхождений URL в кэше; `DBRootUrlBuilder`, `DbRootPart`, `DbRootDeserializer`, `core/tools/dbroot/dbroot_v2.proto` |
| `http://vector.example/vectordb/` | векторная база слоёв | строка в DLL; в кэше — `…/Stars/stars.pb` (8 вхождений) |
| `http://vector.example/weather/clouds/root.kmz` | облачность (KML/KMZ) | строка в DLL |
| `http://vector.example/weather/precipitation/%1.png` | слой осадков | строка в DLL |
| `http://pano.example/cbk`, `http://pano.example/cbk?output=scenefile&cb_client=client&fname=o0_0_0.kmz` | фото-панорамы | строки в DLL |
| `https://tiles.example/mapslt?x=%1&y=%2&z=%3&w=256&h=256&gl=%4&hl=%5&style=68&lyrs=svv\|cb_client:client…` | тайлы панорам | строка в DLL |
| `https://pano-tiles.example/v1/tile?panoid=%1&zoom=$[level]&x=$[x]&y=$[y]&cb_client=client&v=4` | тайлы панорам (новый эндпоинт) | строка в DLL |
| `https://portal.example/rpc/search` | поиск кейса | строка в DLL |
| `http://maps.example/maps/api/geo/GeocodeService.Search` | геокодирование | строка в DLL |
| `http://maps.example/maps/suggest` | подсказки поиска | строка в DLL |
| `http://maps.example/maps/api/elevation/` | высоты по точкам (JSON API) | строка в DLL; основной рельеф — terrain-пакеты через `core.example` |
| `https://maps.example/photometa/v1` | метаданные фото | строка в DLL |
| `https://photos.example/p/%1=x$[x]-y$[y]-z$[level]` | фото/превью | строка в DLL |
| `https://auth.example/o/oauth2/programmatic_auth`, `/o/oauth2/token`, `https://api.example/oauth2/v3/token`, `https://api.example/auth/*` | OAuth-вход и области доступа (сервисы вендора, userinfo) | строки в DLL; `OauthHttpSigner`, `Oauth2HttpSigner`, `AuthLogin` |
| `https://auth.example/ClientLogin` | легаси-аутентификация | строка в DLL |
| `https://docs.example/feeds/default/private/full`, `https://photos-legacy.example/data/…` | легаси-синхронизация пользовательских карт / фото-сервис | строки в DLL |
| `http://support.example/reportcrash`, `http://support.example/support/go/crashpc` | отправка crash-отчётов | строки в EXE и DLL; `MinidumpOptions` |
| `http://support.example/`, `https://portal.example/about/versions/#pro`, `http://portal.example/help/terms_maps.html` | ссылки справки/лицензий/версий | строки в DLL |
| `http://maps.example/mapfiles/kml/…` | иконки KML (pushpin и др.) | строки в DLL |
| `http://portal.example/intl/%1/privacy/`, `http://portal.example/intl/en/images/logos/client_logo.gif` | ссылки в UI | строки в DLL |
| `http://clearinghouse1.fgdc.gov/…`, `http://demo.cubewerx.com/…`, `http://www2.demis.nl/…`, `http://linuxgurrl.agr.ca/…`, `http://www2.dmsolutions.ca/…` | примеры/легаси WMS-серверов | строки в DLL (не подтверждено использованием) |

Поиск по строкам не выявил зашитых названий поставщиков снимков (список зависит от региона/даты). Найдены только обобщённые/исторические enum-идентификаторы провайдеров: `PROVIDER_US_LANDSAT`, `PROVIDER_CN_MAPABC`, `PROVIDER_GEOCENTRE`, `PROVIDER_GEOX`, `PROVIDER_ANASAT`, а также классы `CopyrightsEntry`, `Provider`, `ProviderTable`, `ProviderStat`, `CachedProviderStat` (`client::evll`), `geo_globetrotter_proto_rocktree::Copyright/Copyrights/CopyrightRequest`, `QuadtreeLayer`, `DbRootPart`.

Вывод: **атрибуция и список источников динамические** — приходят с сервера в dbroot и в metadata-ответах RockTree, зависят от региона/даты/слоя.

## Внутренние протоколы (строки путей `.proto` в DLL)

- `repo/core/common/proto/quadtreeset.protodevel` — `QuadtreePacket`, `QuadtreePacket_SparseQuadtreeNode`, `QuadtreeNode`, `QuadtreeLayer`, `ImageryPacket`;
- `repo/core/common/proto/streaming_imagery.proto` — `QuadtreeImageryDatedTile`, `QuadtreeImageryDates`, `QuadtreeImageryTimedTile`;
- `repo/core/tools/dbroot/dbroot_v2.proto` — `EndSnippetProto_RockTreeDataProto`, `EndSnippetProto_FilmstripConfigProto_AlleycatImageryTypeProto`, `DbRootPart`, `DbRootProtoAdapter`, `DbRootUrlBuilder`;
- `repo/core/blending/proto/terrain.proto` — `TerrainPacketExtraDataProto`, `WaterSurfaceTileProto*`;
- `repo/geo/globetrotter/proto/rocktree.proto` — `Mesh`, `Texture`, `TextureData`, `NodeData`, `NodeDataRequest`, `BulkMetadataRequest`, `ViewportMetadataRequest`, `TileKeyBounds`, `NodeKey`, `NodeMetadata`, `PlanetoidMetadata`, `QualityMeasurements`, `Copyright`, `CopyrightRequest`;
- `repo/core/replica/replica.protodevel` — `ReplicaCollection`, `ReplicaDataPacket`, `ReplicaInstanceSet`, `ReplicaTile`;
- `repo/core/diorama/diorama_streaming.proto` — `DioramaDataPacket`, `DioramaMetadata`, `DioramaQuadset`, `DioramaObject`;
- `core`: `ImageryPacket`, `AnimatedShapeDecoder*`, `ShapeDecoder*`, `JpegCommentMessage`, `JpegCommentMessageAcquisitionDate`.

Дополнительные прото-файлы (внутренняя сборка вендора, в основном для фото/поиска/аккаунтов): `geo/photo/proto/*.proto`, `vendor/protobuf/descriptor.proto`, `third_party/tink/proto/tink.proto`, `security/keymaster/keymaster.proto`, `storage/graph/bfg/proto/*.proto`, `net/proto2/...`.

## Что нового даёт разбор кэша

- `Cache\unified_cache_leveldb_leveldb2\` — LevelDB-база (не Chromium Simple Cache): файлы `.sst`, WAL `*.log`, `MANIFEST-*`, `CURRENT`, `LOCK`, журнал `ldbcache_log.txt` с сообщениями compaction («Compacting 1@0 + 5@1 files», «Generated table #3095: 343 keys, 18000 bytes», «Moved #3095 to level-2…»).
- Записи: ключ содержит строку `EVLL <URL>` (иногда с префиксом `\n` или бинарным заголовком `\x1e\x00\x00\x0c9a<\x83m`), значения — бинарные блоки. В снимке WAL:
  - 156 URL-ключей `core.example` (пакеты);
  - 78 записей метаданных по 24 Б (ключ с префиксом `\nEVLL …`);
  - 77 payload-блоков по 32 792 Б + 1 блок 16 306 Б;
  - 79 записей `cachestatus` по 16 Б (единственный не-URL ключ в WAL).
- В `MANIFEST-003092` и SST-файлах встречаются ключи `http://meta.example/?db=…` (dbroot) — они уже были скомпактированы из WAL в таблицы; в активном WAL их нет.
- Иконки кэшируются отдельно в `Cache\icons\` с именами, производными от URL (`core.example_icons_…png`, часть с `&h=32`).
- Веб-данные QtWebKit — в `Cache\qwebdata\general\data8\<bucket>\<id>.d` (HTML5 localStorage-подобный формат QtWebKit).
- Маркер `CACHE_VERSION_717B_64` (0 байт) и `pro_cookies.dat` (44 Б) лежат в корне `Cache\`.
- Размер `models/` — 0 файлов (дисковый кэш COLLADA-моделей пуст на момент анализа).

## Локальные и пользовательские данные

- `…\LocalLow\<Кейс>\myplaces.kml` (+ `myplaces.backup.kml`, датированные бэкапы) — пользовательские метки, пути, туры. Содержимое не анализировалось и в отчёт не включалось.
- `HKCU\SOFTWARE\<Кейс>` — настройки UI, пути `KMLPath`/`CachePath`, GPU-информация, предупреждения рендера.
- `HKLM\SOFTWARE\<Кейс>` — `InstallLocation`, `Version`.
- В кэше `eba98decb2adec9db4.dat` (19 869 Б) в начале данных читается строка `doc.kml`; назначение файла по статике не установлено (вероятно, служебный/индексный файл кэша).

## Команда/параметры, влияющие на данные

Флаги из строк DLL: `-cachepath`, `-kmlpath`, `--disableNetwork`, `--lang`, `--nightlyServer`, `--oauth_url`, `--fullscreen`, `--hidegui`, `--enableRuntimeProfiling`, `--auto_switch_to_ogl`, `--nocrashdetect`, `--hideminidumpdialog`, `-autotest`, `-first`, `-disablemyplaces`, `-novsync`/`--novsync`.
