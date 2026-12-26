# 01. Система, бинарники, кэш

Снято 26.12.2026 на локальной установке.

## Версия и подпись

| Файл | FileVersion | Размер | SHA-256 | Authenticode |
|---|---|---:|---|---|
| `googleearth.exe` | 7.3.7.1463 | 2 205 848 Б | `26367DFB4B079120D6ABB378F31D94D42730382037115023670D29E69225C11F` | Valid, Google LLC |
| `googleearth_pro.dll` | — (нет VersionInfo) | 40 219 800 Б | `FA34462F97869512F3637B6AC1D522EE04DDBB18C09017665EE3D2C7C97AE7CC` | Valid, Google LLC |
| `Qt5WebKit.dll` | 5.5.1.0 | 21,63 МБ | `0A09971950FE656E77F9865A1A2218A17324E919B46C6662AD9464A53C7523F8` | Valid |
| `Qt5Core.dll` | 5.5.1.0 | 4,88 МБ | — | Valid |
| `gdal204.dll` | 2.4.4 | 14,0 МБ | `E94744A4370933DD37F269E6197C7752A5712B8E9EE606E019E501C34B687140` | Valid, OSGeo |
| `libeay32.dll` | 1.0.2u | 2,01 МБ | `D7EF624964BEF264DA6A89532A6D0191B0559D9D89B5A89DB1102AA12CA0E4A7` | Valid |
| `icudt54.dll` | 54.1.0.0 | 24,17 МБ | `D541E9E8D4D7360FA9002F234DDF0C1EA59C99A4B672C5FB7E5C9FBAC6C3E612` | Valid |
| `IGGfx.dll` | — | 2,93 МБ | `0E4F0BE29334C756475F89B20CE897A3D88B7D104E70711F422F97D2A536915D` | Valid |

Все файлы в `client/` имеют дату изменения 25.11.2026 22:12 (кроме иконок/языков/ресурсов); подписи валидны.

## PE-заголовки

| Поле | `googleearth.exe` | `googleearth_pro.dll` |
|---|---|---|
| Машина | AMD64 (PE32+, `0x20b`) | AMD64 (PE32+) |
| Кол-во секций | 8 | 8 |
| `.text` | 1,29 МБ | 26,16 МБ |
| `.rdata` | 0,33 МБ | 9,44 МБ |
| `.pdata` | 0,10 МБ | 2,01 МБ |
| Метка времени PE | 2026-11-25 21:33:33 UTC | 2026-11-25 21:33:19 UTC |
| Linker | 14.0 | 14.0 |
| DLL characteristics | ASLR, NX, High-Entropy VA | ASLR, NX, High-Entropy VA |
| Debug directory | есть | есть |
| Import directory | 520 Б (таблица) | 1180 Б |
| Export directory | нет | 536 функций (включая GDAL/OGR-символы) |
| Delay import | `googleearth_pro.dll` | — |

EXE импортирует `Qt5Core`, `Qt5Widgets`, `IGCore`, `IGUtils`, `KERNEL32`, `USER32`, `ADVAPI32`, `CRYPT32`, `SHELL32`, `OLEAUT32`, `ole32`, `MSVCP140/VCRUNTIME140` и CRT; ядро подгружается отложенно.

`googleearth_pro.dll` импортирует (выборочно, по числу импортируемых имён): `Qt5Widgets` (1826), `Qt5Core` (1321), `Qt5Gui` (508), `Qt5Network` (133), `Qt5WebKitWidgets` (102), `Qt5Multimedia` (57), `Qt5PrintSupport` (36), `Qt5WebKit` (17), `Qt5WinExtras` (1); `IGAttrs` (362), `IGCore` (278), `IGSg` (143), `IGMath` (131), `IGGfx` (109), `IGExportCommon` (96), `IGUtils` (17), `IGOpt` (1), `alchemyext` (9); `gdal204` (241), `avcodec-58` (17), `avformat-58` (18), `avutil-56` (13), `swscale-5` (3), `swresample-3` (5), `ge_exif` (6), `icuuc54` (8), `proj` (1); `LIBEAY32` (15); `GLU32` (9); `WINHTTP` (2: `WinHttpGetIEProxyConfigForCurrentUser`, `WinHttpDetectAutoProxyConfigUrl`), `WININET` (1: `InternetGetConnectedState`), `WINMM` (1), `WSOCK32` (4), `urlmon` (1), `ole32` (17); системные CRT/KERNEL32/USER32/ADVAPI32/CRYPT32/CRYPTUI/GDI32/SHELL32/SHFOLDER/SHLWAPI.

## Реестр

`HKLM\SOFTWARE\Google\Google Earth Pro`:
- `InstallLocation = C:\Program Files\Google\Google Earth Pro\client\`
- `InstallDir = C:\Program Files\Google\Google Earth Pro\`
- `Version = 7.3.7.1463`, `FileAssociationsRegistered = 1`

`HKCU\SOFTWARE\Google\Google Earth Pro` (без чувствительных значений):
- `currentVersion = 7.3.7.1463`, `numRuns = 504`, `numRunsThisVersion = 24`
- `KMLPath = %USERPROFILE%\AppData\LocalLow\Google\GoogleEarth`
- `CachePath = %USERPROFILE%\AppData\LocalLow\Google\GoogleEarth\Cache`
- `gfxVendor = 00001002` (AMD), `gfxChipset = 000015E7`, `gfxDriver = 00031.00000.21921.01000`, `gfxDriverDate = 8/19/2024`, `gfxCardMemoryInMB = 8371`
- `renderWarning-DXforceOGL = false`, `renderWarning-DXunknownCard = false`, `renderWarning-DXvisCtxFailed = false`
- UI/навигация: `visibleWindows-4_3 = {RenderWindow}`, `hiddenWindows-4_3 = {ServerWindow, WebWindow}`, `AlwaysUseExternalBrowser = false`, `StoreCookies = true`, `allowUnsafeBalloons = false`, `allowCrossDomainReq = false`, `includeAppInfoInKml = true`, `buildingHighlight = true`, `UsageStats2 = false`, `GenMinidump = false`, `TimeAnimSpeed = 99`, `TimeZoneName = UTC` и др.
- `Key`, `UID`, `VID`, `PStats`, `CsiFrameStats` — служебные/идентифицирующие значения, в отчёт не переносились.

## Локальный профиль и кэш

`%USERPROFILE%\AppData\LocalLow\Google\GoogleEarth\`:

| Объект | Размер / состав | Назначение |
|---|---|---|
| `myplaces.kml` | 116 409 Б | пользовательские метки/места (не анализировались по содержанию) |
| `myplaces.backup.kml`, `myplaces.backup.2026-05-12T21_03_44Z.kml` | 116 409 / 34 183 Б | резервные копии |
| `repair_tool_backup.2026-01-22T18_30_23Z\myplaces.kml` | 57 574 Б | бэкап repair_tool |
| `Cache\CACHE_VERSION_717B_64` | 0 Б | маркер версии формата кэша (717B = 7.1.7?) |
| `Cache\pro_cookies.dat` | 44 Б | cookies (бинарные, не разбирались) |
| `Cache\eba98decb2adec9db4.dat` | 19 869 Б | бинарный файл, в начале читается `doc.kml` (назначение не установлено) |
| `Cache\icons\` | 17 файлов PNG | иконки с именами `kh.google.com_icons_<name>.png` (напр. `kh.google.com_icons_flag64_l.png&h=32`) |
| `Cache\qwebdata\general\data8\...` | 4 файла `.d`, ~0,1 МБ | локальное хранилище QtWebKit |
| `Cache\unified_cache_leveldb_leveldb2\` | 667 `.sst` (1351,2 МБ), `003204.log` (2,56 МБ), `MANIFEST-003092` (165 938 Б), `CURRENT`, `LOCK`, `ldbcache_log.txt` (16 687 Б) | основной дисковый кэш (LevelDB) |

Размеры подкаталогов `Cache\`: `unified_cache_leveldb_leveldb2` — 1353,8 МБ (672 файла), `icons` — 17 файлов (<0,01 МБ), `qwebdata` — 4 файла (~0,1 МБ), `models` — пусто.

## Активный журнал WAL `003204.log`

Разобран как LevelDB write-ahead log (блоки 32 КиБ, заголовки 7 байт: CRC32, длина, тип; полезная нагрузка — WriteBatch: seq 8 Б, count 4 Б, затем tag=1 (put) + varint key + varint value).

- Размер файла: 2 561 852 Б.
- Put-записей: **235**, уникальных ключей: **157**.
- Ключи с URL: **156** — все `http://kh.google.com:80/<base64-токен>` (`key: EVLL http://kh.google.com:80/AAAAAAAA…=`).
- Служебные ключи без URL: **79** — `cachestatus` (16-байтовые значения), часть ключей имеет вид `\nEVLL http://…` (24-байтовое значение) — метаданные к URL-записям.
- Распределение размеров значений: 32 792 Б — 77 шт.; 16 306 Б — 1 шт.; 24 Б — 78 шт.; 16 Б — 79 шт.
- Пример ключа/значения: `…EVLL http://kh.google.com:80/AAAAAAAAAAAAAAAAAAAAANwDgwEOAAAAoDdDjAAAAAA=` → 16 306 Б бинарных данных (заголовок `55 97 78 32 d1 38 00 42 0f…`).

## Вхождения URL в файлах кэша (весь каталог `unified_cache_leveldb_leveldb2`)

Поиск по всем файлам каталога (включая `.sst`, `MANIFEST`, `003204.log`) дал:

| Хост | Вхождений строк URL |
|---|---:|
| `kh.google.com` | 82 358 |
| `khmdb.google.com` | 3 856 |
| `mw1.google.com` | 8 (все — `http://mw1.google.com/mw-earth-vectordb/Stars/stars.pb`) |

Примеры:
- `http://kh.google.com:80/AAAAAAAAAAAAAAAAAAAAABIEggENIAAAwDOvggAAAAA=`
- `http://khmdb.google.com:80/?db=tmAAAAAAAAAAAAAAAAAAAAAHQBhgEPAAAArGa6ggAAAAA=`
- `http://mw1.google.com/mw-earth-vectordb/Stars/stars.pb`

Оговорка: это число вхождений подстрок в файлах кэша (ключи/индексы/манифест), а не точное число уникальных объектов.
