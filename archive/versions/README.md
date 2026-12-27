# Версии GeoLoom · 27 декабря 2026

Две рабочие версии на момент снимка. Номер 1.0.7 совпадает у разных сборок, поэтому для воспроизведения нужен хеш.

| Назначение | Версия | Как найти |
|---|---|---|
| Работающая копия, контроль A | [1.0.7 · f90011a](https://github.com/mtul-design/GeoLoom/tree/f90011a2a85a51943be0207eb7cbefd71f11c0b4) | Проверена по запущенному EXE и десяти ресурсам. Ветка `feature/editor-usability-sprint` на `26e15eb` содержит тот же код и запись о сборке |
| Разработка рельефа B | [feature/terrain-streaming-v3](https://github.com/mtul-design/GeoLoom/tree/feature/terrain-streaming-v3) | В снимке `79bf29c`. Сохранены код редактора 1.0.7 и оптимизации `1688278`. [Инженерный отчёт](../../docs/TERRAIN_STREAMING_V3.md) |

Тег `v1.0.7` и main на дату снимка соответствуют `d649490`, сборке из меню «Пуск». До `f90011a` после этого тега добавлено 11 коммитов. Назначение ярлыков и веток не менялось.

## Состав архива

В локальном файле `geoloom-2026-12-27.bundle` сохранена полная достижимая история всех 25 локальных веток и двух тегов. Объём 139 892 133 байта. SHA-256 — `24723661D5F6DB2499512BABA396CC181B6FA9DE83DB20920B00406F326E0762`. В Git хранится этот каталог версий с точными ссылками. Двоичный архив остаётся только локально. Он не включает рабочие профили, результаты измерений и незакоммиченные правки. Активные ветки продолжают меняться, хеши ниже зафиксированы на дату снимка.

Проверено восстановление в пустой зеркальный репозиторий с полным `git fsck` и сопоставлением всех 27 ссылок. Из корня рабочей копии можно проверить архив и открыть нужный коммит в **новом** каталоге.

```powershell
$bundle = "archive/versions/geoloom-2026-12-27.bundle"
Get-FileHash $bundle -Algorithm SHA256
git bundle verify $bundle
git clone --branch feature/editor-usability-sprint $bundle ../GeoLoom-restored
git -C ../GeoLoom-restored switch --detach f90011a
```

## Указатель снимка

Одинаковые хеши у нескольких имён означают общий снимок исходников. Архивирование не удаляет ссылки и не перемещает каталоги.

| Ссылка | Коммит | Содержимое |
|---|---|---|
| dev | [822ef65](https://github.com/mtul-design/GeoLoom/commit/822ef6550d62ae403492e56d3493facb11f715d0) | Stream both zoom directions, switch Esri at 100 km and share a 2 GB cache budget across layers |
| docs/gis-editor-spec | [67cd8dc](https://github.com/mtul-design/GeoLoom/commit/67cd8dc26296de4bed2ed64b8942a574269afd94) | Specify GIS layers, measurement analysis and interactive 2D and 3D editing |
| docs/native-renderer-experiment | [2b36549](https://github.com/mtul-design/GeoLoom/commit/2b365494b3972fb784a9664a9c816adf51cb35c7) | Prioritize controlled terrain profiling before native renderer trials |
| feature/editor-card-integration | [d649490](https://github.com/mtul-design/GeoLoom/commit/d6494908eb7a7a7afefd0cead28185e02e706f73) | Prepare GeoLoom 1.0.7 |
| feature/editor-card-prototype | [a31496a](https://github.com/mtul-design/GeoLoom/commit/a31496acec381e19ff966c06a40372b52c9fe776) | Restructure object card properties hierarchy |
| feature/editor-usability-sprint | [26e15eb](https://github.com/mtul-design/GeoLoom/commit/26e15eb3e268bbb3a30687c12a1596f8d5652593) | Record GeoLoom 1.0.7 build with all changes |
| feature/esri-loading-fix | [2170655](https://github.com/mtul-design/GeoLoom/commit/2170655625ff80f16c85e1a6ce9c997bb466a70a) | Fix pitched tile budgets and reduce Esri loading stalls |
| feature/gis-editor | [9d166bb](https://github.com/mtul-design/GeoLoom/commit/9d166bb1be27b68028ca271a2d83d65f06483547) | Plan GIS editor delivery and verification against P1–P12 |
| feature/gis-editor-resume | [d6334be](https://github.com/mtul-design/GeoLoom/commit/d6334be941cb43d69974084f86b541a997bd0ad5) | Label line and path endpoints with distances |
| feature/import-redesign | [d649490](https://github.com/mtul-design/GeoLoom/commit/d6494908eb7a7a7afefd0cead28185e02e706f73) | Prepare GeoLoom 1.0.7 |
| feature/layer-hierarchy | [ab490f7](https://github.com/mtul-design/GeoLoom/commit/ab490f76579d453b51abaa61d06dc90b85a070c4) | Record layer hierarchy merge and app restart |
| feature/lod-polish | [407c26b](https://github.com/mtul-design/GeoLoom/commit/407c26bd20df8090ab6c0b7ba56f1458a4e275d4) | Keep center tiles sharp while limiting pitched tile budget |
| feature/lod-rings | [431ebe5](https://github.com/mtul-design/GeoLoom/commit/431ebe5874794a6c59f21805a481c50546b927d9) | Keep zoom levels crisp, prewarm Esri at 35-50 km and retire old sources safely |
| feature/optimization | [b00efec](https://github.com/mtul-design/GeoLoom/commit/b00efec468b7a7c01059a7acb93601a160276414) | Harden optimization guards and record final measurements |
| feature/remove-reset-layers | [fbc6d9a](https://github.com/mtul-design/GeoLoom/commit/fbc6d9afcedceebf1042ea8699411ec440619805) | Remove reset layers button from layers panel |
| feature/repo-structure | [f77c2fc](https://github.com/mtul-design/GeoLoom/commit/f77c2fc576dd72015d95e43395b7afcb0c6d784a) | Graduate MVP into product layout and add dev workflow |
| feature/sky-look-clip | [f12dbea](https://github.com/mtul-design/GeoLoom/commit/f12dbea35864af8bc2bc1b48b94b2cd8a3cc0f8b) | Keep objects above camera rendered during sky look |
| feature/terrain-streaming-v3 | [79bf29c](https://github.com/mtul-design/GeoLoom/commit/79bf29c6ab70bac45072b6499a06ba53ad75e579) | Bring the running 1.0.7 editor build into the isolated terrain experiment |
| fix/esri-zoom-coverage | [fd673f9](https://github.com/mtul-design/GeoLoom/commit/fd673f94d44a1491cbb0463ce39d561a97197ceb) | Add agent optimization guide with feature branch workflow |
| fix/remove-reset-layers-main | [03afdcd](https://github.com/mtul-design/GeoLoom/commit/03afdcd321c50be61b1e58fdd5ff9ace04a3817b) | Remove reset layers button from layers panel |
| fix/satellite-vector-layers | [2018868](https://github.com/mtul-design/GeoLoom/commit/20188689990961b9e69bdf0250f2dc565adf08d6) | Show OSM water and place labels above satellite imagery |
| fix/terrain-points | [3312105](https://github.com/mtul-design/GeoLoom/commit/3312105f575534b57033fce255b37aabf1fca90e) | Keep points and labels visible over 3D terrain |
| main | [d649490](https://github.com/mtul-design/GeoLoom/commit/d6494908eb7a7a7afefd0cead28185e02e706f73) | Prepare GeoLoom 1.0.7 |
| perf/terrain-render | [1688278](https://github.com/mtul-design/GeoLoom/commit/168827863436325721c557aaad996a83522d42d2) | Compare terrain streaming with prior case study and document queued tile priority |
| test/optimization | [f07575b](https://github.com/mtul-design/GeoLoom/commit/f07575b1f40eaa2a9fd98c7a67810de34631cc7d) | Merge optimization into GIS editor test branch |
| тег v1.0.0 | [f51094e](https://github.com/mtul-design/GeoLoom/commit/f51094ee8aa76ea3d34aa30cf482df787eea37f1) | Add .NET 10 self-contained Windows installer |
| тег v1.0.7 | [d649490](https://github.com/mtul-design/GeoLoom/commit/d6494908eb7a7a7afefd0cead28185e02e706f73) | Prepare GeoLoom 1.0.7 |
