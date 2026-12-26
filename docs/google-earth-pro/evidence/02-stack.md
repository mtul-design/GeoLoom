# 02. Технологический стек и состав поставки

Каталог `C:\Program Files\Google\Google Earth Pro\client` (сокращённо, главное).

## Ядро и UI

- `googleearth.exe` (2,1 МБ) — лаунчер: Qt5Core + Qt5Widgets + IGCore/IGUtils; `googleearth_pro.dll` указан в **delay import**.
- `googleearth_pro.dll` (38,36 МиБ; `.text` 26,16 МиБ) — почти вся логика: Keyhole/EVLL-движок, KML, сеть, кэш, UI-диалоги, встроенный GDAL-интерфейс.
- RTTI-пространства имён (число уникальных классов в скобках): `earth::evll` (686), `earth::plugin` (508 записей RTTI), `earth::geobase` (335), `earth::navigate`, `geo_photo_service`, `earth`, `kmldom`, `earth::common`, `earth::layer` (61), `earth::client` (56), `earth::net` (48), `keyhole::dbroot`, `earth::wms1_1_1`, `earth::gis`, `keyhole`, `earth::cache` (24), `earth::render` (20), `kmldom/kmlengine`, `leveldb`, `google::protobuf_opensource`, `kdu_core/kd_core_local` (Kakadu JPEG2000), `security` (Tink/Keymaster и др.), `proto2`, `domGl_pipeline_settings`, `domGles_pipeline_settings`, `domFx_basic_type_common` (Collada DOM).
- Пути сборки в строках: `C:\tmpfs\src\piper\branches\earth_branch\earth_7_3_7_branch\googleclient\earth\client\...`, `google3\third_party\protobuf_legacy_opensource`, `google3\third_party\crunch\inc\crn_decomp.h`, `googleclient\third_party\leveldb\...`. Исходники — C++ Google-internal сборки (Piper, ветка `earth_7_3_7_branch`).

## Qt 5.5.1

Присутствуют DLL: `Qt5Core`, `Qt5Gui`, `Qt5Widgets`, `Qt5Network`, `Qt5OpenGL`, `Qt5Qml`, `Qt5Quick`, `Qt5Script`, `Qt5ScriptTools`, `Qt5WebKit`, `Qt5WebKitWidgets`, `Qt5WebChannel`, `Qt5Multimedia`, `Qt5MultimediaWidgets`, `Qt5Positioning`, `Qt5Sensors`, `Qt5Sql`, `Qt5Svg`, `Qt5PrintSupport`, `Qt5WinExtras`, `Qt5DBus`.

- `qt.conf`: `[Paths] Plugins = plugins`, `[Platforms] WindowsArguments = dpiawareness=1`.
- `googleearth2x.bat`: `set QT_DEVICE_PIXEL_RATIO=2` и запуск `googleearth.exe`.
- Плагины `plugins/`: `platforms/qwindows.dll`, `qdirect2d.dll`, `qoffscreen.dll`, `qminimal.dll`; `imageformats/qdds.dll`, `qjp2.dll` (JPEG2000), `qjpeg`, `qwebp`, `qtiff`, `qsvg`, `qmng`, `qgif`, `qicns`, `qico`, `qtga`, `qwbmp`; `bearer/qgenericbearer.dll`; `mediaservice/dsengine.dll`, `wmfengine.dll`, `qtmedia_audioengine.dll`; `audio/qtaudio_windows.dll`; `printsupport/windowsprintersupport.dll`; `npgeinprocessplugin.dll` (2,63 МБ, in-process NPAPI-плагин для QtWebKit).
- Языки: `lang/*.qm` (Qt-переводы; `ru.qm` 0,38 МБ, `en.qm` 0 байт — английский вкомпилирован).
- Ресурсы: `res/*.rcc` (Qt binary resources): `application.rcc` (685 КБ; внутри имена `about.html`, `aboutlogo_pro.png`, `browser_shadow.9.png`, `google_earth_splash.png`, `*.locale`), `balloons.rcc`, `default_myplaces.rcc`, `effects.rcc`, `leftpanel-common.rcc`, `leftpanel-layer.rcc`, `licenses.rcc`, `localshapes.rcc`, `navcontrols.rcc`, `print.rcc`, `terrainmgr.rcc`, `toolbar.rcc`, `tourcontrols.rcc`, `statusbar.rcc` и др. Часть `.rcc` содержит zlib-сжатые KML (в `default_myplaces.rcc` распаковался KML `default_my_places`). В `application.rcc` среди имён ресурсов — только HTML/PNG/JPEG/locale; QML-файлов в явном виде не обнаружено.
- Прямые импорты `googleearth_pro.dll` из Qt: `Qt5Widgets` (1826 имён), `Qt5Core` (1321), `Qt5Gui` (508), `Qt5Network` (133), `Qt5WebKitWidgets` (102), `Qt5Multimedia` (57), `Qt5PrintSupport` (36), `Qt5WebKit` (17), `Qt5WinExtras` (1). `Qt5OpenGL/Qml/Quick/Script/Sql` в поставке есть, но напрямую из core-DLL не импортируются (могут использоваться плагинами/QtWebKit/ресурсами).
- Сетевой слой Qt: `QNetworkAccessManager`, `QNetworkRequest`, `QNetworkReply`, `QNetworkCookieJar`, `QNetworkDiskCache`, TLS через `libeay32/ssleay32` 1.0.2u.

## Графика: Alchemy (Gap) + OpenGL / ANGLE → D3D9

DLL:
- `IGCore.dll` (1,51 МБ) — `Gap::Core::igObject`, `igMemoryPool`, `igMallocMemoryPool`, `igIGBFile`;
- `IGGfx.dll` (2,93 МБ) — `Gap::Gfx::igVisualContext`, `igTextureAttr`, `igOglVertexArray1_1`, `igCachedTexture`, `igVBOBlock`, `igGfxShaderConstant`, типы сжатых текстур (`igImage::isCompressed`); импортирует `OPENGL32.dll` (88 функций);
- `IGSg.dll` (1,63 МБ) — сцена (`igNode`, `igGroup`, `igTransform`, `igBoundingBoxesMaker`);
- `IGAttrs.dll` (0,91 МБ) — атрибуты (`igTextureAttr`, `setTextureMaxAnisotropy`, `igAttrContext`);
- `IGMath.dll`, `IGUtils.dll`, `IGOpt.dll` (`libIGOpt_arkRegister`), `IGExportCommon.dll`, `alchemyext.dll` (`GETextureAttr`, `SetTextureResource`, `SetPostApplyCallback`);
- `alchemy/ogl/` — копии IGAttrs/IGGfx/IGSg для десктопного OpenGL;
- `alchemy/ogles20/` — IGAttrs/IGGfx/IGSg + `libEGL.dll`, `libGLESv2.dll`; у `libGLESv2.dll` экспорты `gl::*`/`egl::*`/`ANGLEPlatform*`, импорт `d3d9.dll` (`Direct3DCreate9`), рядом `d3dcompiler_47.dll` (4,0 МБ) — **ANGLE OpenGL ES 2.0 → Direct3D 9**;
- `alchemy/optimizations/IGOptExtension.dll`.

Шейдеры (`client/shaders/`): `atmosphere.glsles{f,v,lib}`, `stars.glsles{f,v}`, `watersurface.glsles{f,v}`, `hammer_aitoff.glsles{f,v}`, `precipitation_double_cone.glsles{f,v}`, `speedtree_*` (`stbillboard`, `stbranch`, `stfrond`, `stleafcard`, `stleafmesh` в вариантах `glslesf/glslesv`, `arbfp1/arbvp1`, `ps_2_0/vs_2_0`, `.asd`, `.cfg`), `stcommonobjects.ini`, `speedtree_configuration_glsles.h`, `lighting.h`, `color.h`, `glsles.h`, `viewshed.h`, `water.glsllib`.

Строки UI про графику: «DirectX 9 (native)», «OpenGL», «OpenGL ES 2.0», «OpenGL Software Emulation», «Use DirectX for drawing 3D graphics», «Use OpenGL for drawing 3D graphics», «Google Earth can not run without DirectX version 9», предупреждения о переключении DirectX↔OpenGL, «Antialiasing», «Anisotropic Filtering», «Texture compression», «VSync», «Video frame rate…».

## Конфиги графики/оптимизации

- `drivers.ini` (3803 Б) — конфиг Alchemy (см. полный текст в [04-optimization.md](04-optimization.md)): `CPUVertexBlendEfficiency=1.2`, `GPUVertexShaderPerfRating=4.0`, `GPUTLPerfRating=1.0`, `discardOriginalTextureImages=true`, `enableTexturePooling=true`, `texturePoolCapacity=128`, `texturePoolMinDimension=32`, `texturePoolMaxDimension=256`, `Render/hardwareTextureCompression=true`, `Render/useSimplifiedWaterShader=false`, `PerformanceQuality/minNumBuildings=50`, `maxNumBuildings=150`, `minBuildingPerfScore=0.5`, `maxBuildingPerfScore=2.0`, `buildingScalingPower=1`, `emulateFixedFunctionWithGL2Shaders=true`, `Render/enableGLSLShaders=true`, `enableMipmaps=true`, `enableVertexBufferObjects=true`, `geometryUsesVBOByDefault=false`; правила `OS = win_nt`: для `ogl` при OpenGL 1.x — `forceDX=true`, при отсутствии GL2-шейдеров — `cantRun=true`; для `ogles20` без GL2-шейдеров — `cantRun=true`.
- `PCOptimizations.ini` (661 Б) — «Optimizer configuration generated by sgFinalizer»: `optimizationCount=2`, `hierarchyCheck=true`, оптимизации `igRemoveNames` и `igCreateBoundingBoxes` (`optimize=true`, `removeOldVolumes=true`, `createNewVolumes=true`).
- `ImporterGlobalSettings.ini` (983 Б) и `ImporterUISettings.ini` (5054 Б) — настройки Alchemy-экспортера/импортера для 3ds Max (UI).

## Сторонние библиотеки и утилиты

| Файл(ы) | Версия | Роль |
|---|---|---|
| `gdal204.dll` (14 МБ), `proj.dll` (0,53 МБ) | GDAL 2.4.4 | растры/векторы, DEM, перепроецирование; в `res/gdal/` — словари EPSG/ESRI/дат и т. п. |
| `libexpat.dll` (0,15 МБ) | — | XML/KML |
| `gpsbabel.exe` (1,12 МБ) | — | импорт GPS-данных |
| `ge_exif.dll` (0,29 МБ) | — | EXIF (`exif_data_new_from_data`, `exif_get_rational`) |
| `icudt54/icuin54/icuuc54` | ICU 54.1.0.0 | Unicode, локали, сортировка |
| `libeay32.dll`, `ssleay32.dll` | OpenSSL 1.0.2u | TLS/криптография |
| `avcodec-58.dll` (8,48 МБ), `avformat-58.dll` (3,08 МБ), `swscale-5.dll`, `swresample-3.dll`, `avutil-56.dll` | FFmpeg 4.x ABI (libavcodec 58, libavformat 58, libavutil 56) | декод/энкод видео-аудио (туры, Movie Maker) |
| `d3dcompiler_47.dll` (3,98 МБ) | — | компиляция HLSL для ANGLE/D3D9 |
| `repair_tool.exe` (0,34 МБ) + `res/repair_tool.rcc` | — | восстановление установки/профиля |

Внутри `googleearth_pro.dll` (по строкам/RTTI, не отдельными DLL):
- protobuf (`google::protobuf_opensource`, схемы `quadtreeset.protodevel`, `streaming_imagery.proto`, `dbroot_v2.proto`, `terrain.proto`, `rocktree.proto`, `replica.protodevel`, `diorama_streaming.proto`, `geo/photo/proto/*`);
- LevelDB (`leveldb::Cache`, `ShardedLRUCache`, `TwoLevelIterator`, `Version`, `leveldb.BytewiseComparator`);
- Kakadu JPEG2000 (`kdu_core`, `kd_core_local`, классы `kdu_block_decoder_base`, `kdu_codestream`, `kdu_thread_entity`);
- Crunch (`third_party/crunch/inc/crn_decomp.h`), zlib 1.2.11 («deflate 1.2.11 Copyright 1995-2017 Jean-loup Gailly and Mark Adler»), libjpeg, libpng, libtiff, libwebp, Minizip;
- Collada DOM (`domGl_*`, `domGles_*`, `domFx_*`, `COLLADASchema`), SpeedTree;
- компоненты Tink/Keymaster (`security::keymaster`, `third_party/tink/proto/tink.proto`), Google Photos (`geo_photo_service`, `photos::*`), `google::protobuf_opensource`, `Json`/JsonCpp (`Json::StreamWriter`).

## Упоминаемые в EXE/DLL внешние сервисы (строки)

`earth.google.com/reportcrash`, `earth.google.com/support/go/crashpc`, `http://earth.google.com/`, `clients2.google.com`, `chromereporting-pa.googleapis.com`, `csi.gstatic.com`, `dl.google.com`, `accounts.google.com`, `*.googleapis.com`, `www.google.com/earth/about/versions/#earth-pro`.

Классы диагностики: `MinidumpOptions`, `EarthStartupQuitter`, `--hideminidumpdialog`, `--nocrashdetect`, `--enableRuntimeProfiling`, `FrameProfiler`, `StutterRecorder`, `CsiLogServer`.
