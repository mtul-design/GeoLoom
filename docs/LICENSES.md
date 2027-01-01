# Источники данных

Предварительная проверка страниц 23.12.2026 по дате рабочей среды. Данные не скачаны. Перед подключением повторно открыть полные условия конкретной версии и канала доставки, сохранить дату, ссылку и точную атрибуцию. Пока проверка не завершена, слой отключён, exportAllowed = false. Неразрешённые слои исключать из файла с предупреждением. Атрибуцию видимых слоёв показывать на карте и включать в разрешённые выгрузки.

| Источник и условия | Коммерческое использование | Хранение и кэш | Экспорт и авторство |
|---|---|---|---|
| [OpenStreetMap](https://www.openstreetmap.org/copyright), ODbL 1.0 | Допускается с условиями ODbL | [Shortbread v1](https://vector.openstreetmap.org/shortbread_v1/tilejson.json) по [правилам OSMF](https://operations.osmfoundation.org/policies/vector/). Только текущий вид, стандартный HTTP-кэш браузера | Для карты © OpenStreetMap contributors и ссылка на лицензию, в PNG полный URL https://www.openstreetmap.org/copyright. Для производной базы проверить требования распространения |
| [Sentinel-2, правовое уведомление](https://sentinels.copernicus.eu/documents/247904/690755/Sentinel_Data_Legal_Notice) | Допускается законное повторное использование | Хранить собственную мозаику после проверки условий загрузки. Для EOX Sentinel-2 cloudless 2016 (CC BY 4.0) предустановлены обзорные тайлы z0–6 с атрибуцией; онлайн-кэш просмотренных тайлов в профиле в пределах общего лимита. Версии 2018–2025 (CC BY-NC-SA) не использовать | Для обработанной мозаики “Contains modified Copernicus Sentinel data [Year]” с фактическим годом данных |
| [Copernicus DEM GLO-30](https://dataspace.copernicus.eu/explore-data/data-collections/copernicus-contributing-missions/collections-description/COP-DEM) | Проверить полный текст лицензии выбранной поставки | Проверить права на локальные копии и тайлы | Для производных данных взять дословное уведомление WorldDEM-30 из раздела Licensing and citation guidelines. Проверить отдельно профиль и тайлы |
| [HydroRIVERS и HydroSHEDS](https://www.hydrosheds.org/products/hydrorivers) | Для HydroRIVERS допускается по условиям HydroSHEDS | Проверить соглашение в технической документации | Уточнить цитирование и ограничения передачи сети до включения в GeoJSON |
| [MERIT Hydro](https://global-hydrodynamics.github.io/MERIT_Hydro/) | Для возможной публикации с монетизацией рассматривать ODbL 1.0. Вариант CC BY-NC 4.0 для неё не подходит | Сверить способ получения и хранение по выбранной лицензии | Проверить границы производной базы, порядок открытой публикации по ODbL и точную ссылку на авторов |
| ESA WorldCover 2021 и Köppen–Geiger | Не проверено | Не проверено | До подключения найти первичные условия и авторство. Сравнить версии климата 2018 и 2023 по периоду наблюдений, покрытию и разрешению |

## Выбор гидрографии

HydroRIVERS даёт готовые векторные линии на основе сетки 15″. Порог включения рек может оставлять пробелы в верховьях. Одних линий недостаточно для контура по произвольному створу. MERIT Hydro даёт направления стока на сетке 3″. При равном охвате это в 25 раз больше ячеек, чем у растра 15″. Для двух рабочих полей на условной сетке 450 м потребуется около 10 МБ против 260 МБ при 90 м. Размер векторного файла измерить отдельно. Точность сравнить по смещению русел и ошибке площади на одних и тех же створах.

Прямые URL тайлов, скрейпинг и проксирование карт Google, Яндекса и Bing исключены. FABDEM в план не входит.

## Дополнения для настольной версии

Предварительная проверка 23.12.2026. Подключения пока выключены. Разрешение на показ само по себе не разрешает анализ снимков, создание нормалей, хранение тайлов или экспорт.

- [ESA WorldCover](https://esa-worldcover.org/en/data-access) и [каталог AWS](https://registry.opendata.aws/esa-worldcover/). Для классификации 2021 v200 указана CC BY 4.0, допускающая коммерческое использование, хранение и переработку с указанием авторства и изменений. До подключения перенести точную цитату для версии 2021 и проверить условия S3. Эта запись уточняет строку WorldCover в таблице выше.
- [Open-Meteo](https://open-meteo.com/en/docs) и [условия API](https://open-meteo.com/en/terms). Бесплатный API только для некоммерческого использования. Для личного прототипа указать источник со ссылкой на Open-Meteo. Проверить атрибуцию модели, хранение и экспорт до включения. Для публичной сборки повторно проверить режим использования.
- [Google Map Tiles API](https://developers.google.com/maps/documentation/tile/policies). Есть ограничения на хранение и повторное использование. Не использовать для генерации нормалей. Проверить договор, оплату, режим desktop, совместимость с другими слоями и обязательные логотипы.
- [Яндекс Карты](https://yandex.ru/maps-api/tariffs). Наличие веб-тарифа не подтверждает права на распространение в настольном клиенте. Не включать до проверки договора и подходящего API.
- [Bing Maps](https://learn.microsoft.com/en-us/bingmaps/getting-started). Бесплатные Basic-аккаунты больше не обслуживаются. Для нового подключения рассмотреть Azure Maps, условия отдельно не проверены.
- Архивные листы, включая Генштаб. Фиксировать издателя, год, источник, права и разрешения для каждого набора. В поставку не включать без проверки. Экспорт по умолчанию отключён.
- [OpenAI API](https://developers.openai.com/api/docs/quickstart), [вызов инструментов](https://developers.openai.com/api/docs/guides/function-calling), [тарифы](https://openai.com/api/pricing/). До подключения проверить доступность сервиса, стоимость выбранной модели и обработку данных.

## Данные установленной обзорной карты

[Natural Earth](https://www.naturalearthdata.com/about/terms-of-use/), проверено 23.12.2026. Векторные наборы 1:10 млн предоставлены как public domain. Разрешены коммерческое использование, хранение, кэширование, модификация и экспорт. Добровольная атрибуция «Made with Natural Earth». Источник — naturalearth.s3.amazonaws.com, слои суши, озёр, рек и границ. Генерализация ограничивает точность на крупных масштабах.

MapLibre GL JS 5.15.0 — BSD-3-Clause, локальная поставка без платы за просмотры, полный текст в app/vendor/LICENSE.txt.

Microsoft.Web.WebView2 1.0.3537.50 согласован для Windows. Условия и уведомления поставляются в GeoLoom/WebView2-LICENSE.txt и GeoLoom/WebView2-NOTICE.txt.
IBM Plex Sans и IBM Plex Mono из Google Fonts поставляются локально. Тексты SIL Open Font License приложены в app/fonts/ibmplexsans-OFL.txt и app/fonts/ibmplexmono-OFL.txt.

## Онлайн-слои · проверка 23.12.2026

- [EOX::Maps](https://maps.eox.at/) и [WMTS](https://tiles.maps.eox.at/wmts/1.0.0/WMTSCapabilities.xml), идентификатор s2cloudless_3857, матрица g. EOxCloudless by EOX IT Services GmbH (Contains modified Copernicus Sentinel data 2016), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Обзорные тайлы z0–6 предустановлены локально; онлайн-тайлы z7–14 и автоматический кэш просмотренных тайлов в пределах общего лимита в профиле приложения используются при приближении. Атрибуция EOX и CC BY выводится на карте; экспорт растра отключён.
- [NASA GIBS](https://nasa-gibs.github.io/gibs-api-docs/), [WMTS](https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/1.0.0/WMTSCapabilities.xml), VIIRS_CityLights_2012, GoogleMapsCompatible_Level8. Атрибуция NASA Earth Observatory / NOAA, VIIRS 2012 via NASA GIBS. We acknowledge the use of imagery provided by services from NASA's Global Imagery Browse Services (GIBS), part of NASA's Earth Science Data and Information System (ESDIS). [Условия NASA](https://www.nasa.gov/nasa-brand-center/images-and-media/). Открытая визуализация с указанием источника. Отдельно проверить права сторонних правообладателей до коммерческого распространения, создания постоянного кэша и экспорта. В этой версии только просмотр, экспорт растра отключён.

Онлайн-сервисы получают адреса тайлов видимой территории и IP при выборе пользователем. В GeoJSON попадает только пользовательская геометрия с её свойствами.

## Рельеф · 23.12.2026

Профиль высоты и уклонов (`app/profile.js`) и обход крутых склонов на собственных пеших участках (`app/route.js`, `terrainWalkingPath`) используют те же DEM-тайлы, без отдельного источника данных; экспортированные PNG/SVG/HTML и прямые резервные отрезки формируются локально в приложении.

[Mapzen Terrain Tiles](https://registry.opendata.aws/terrain-tiles/) через AWS Open Data, Terrarium RGB, EPSG:3857. [Условия отдельных наборов и обязательная атрибуция](https://github.com/tilezen/joerd/blob/master/docs/attribution.md). Открытые данные из нескольких источников с различными условиями. Используем для просмотра. Постоянное кэширование, экспорт высот и коммерческое распространение пока не реализованы и требуют проверки лицензий по территории. На карте указывается Mapzen, в источниках приведены уведомления поставщиков. Метры высоты декодируются как R × 256 + G + B / 256 − 32768. Разрешение и точность зависят от места и масштаба. Онлайн-источник получает номера видимых тайлов. Это визуальная ЦМР без гидрологической коррекции.

[Mapterhorn Terrain](https://mapterhorn.com/) — резервный источник Terrarium-высот (`tiles.mapterhorn.com/{z}/{x}/{y}.webp`, tileSize 512): глобальные 30 м и более детальные национальные данные, открытые лицензии с обязательной атрибуцией [Mapterhorn](https://mapterhorn.com/attribution). Загружается только при ошибке основного источника Mapzen; сервер получает номера видимых тайлов.

[Copernicus DEM GLO-30](https://dataspace.copernicus.eu/explore-data/data-collections/copernicus-contributing-missions/collections-description/COP-DEM) — второй резервный Terrarium-источник через публичный сервис OpenAerialMap (`https://api.imagery.hotosm.org/raster/collections/cop-dem-glo-30/tiles/WebMercatorQuad/{z}/{x}/{y}.png?assets=data&algorithm=terrarium`), включается только при ошибке Mapzen и Mapterhorn. Атрибуция: © DLR e.V. 2010-2014 and © Airbus Defence and Space GmbH 2014-2018 provided under COPERNICUS by the European Union and ESA; all rights reserved. Данные используются для отображения рельефа и расчёта изолиний без постоянного хранения; сервис получает номера запрошенных тайлов и IP-адрес. Доступность зависит от публичного бакета Copernicus на AWS.



## Ночное небо · 24.12.2026

[Deep Star Maps 2020](https://svs.gsfc.nasa.gov/4851/), NASA/Goddard Space Flight Center Scientific Visualization Studio. Gaia DR2: ESA/Gaia/DPAC. Основная панорама 8192 × 4096 взята из [NASA SVS](https://assets.science.nasa.gov/content/dam/science/cds/svs/a000000/a004800/a004851/starmap_2020_8k_gal.exr) и перекодирована в JPEG. Резервная панорама 4096 × 2048 взята из [Wikimedia Commons](https://commons.wikimedia.org/wiki/File:Deep_Star_Maps_2020_%E2%80%93_Starmap_2020_64k_gal.jpg), уменьшена и немного осветлена для фона приложения. Материалы NASA используются по [рекомендациям NASA по использованию изображений](https://www.nasa.gov/nasa-brand-center/images-and-media/), без логотипов и без заявления о поддержке NASA.

## Облачность

Локальная карта предоставлена владельцем проекта (cloud_combined_8192.tif), перекодирована в WebP без изменения разрешения. Условия дальнейшего распространения исходной карты не указаны.

Онлайн · [Live Cloud Maps, Matt Eason](https://github.com/matteason/live-cloud-maps), CC0. Contains modified EUMETSAT data. Снимки обновляются каждые три часа, в полярных областях данные отражены, возможны пробелы.


## Спутник · EOX Sentinel-2 cloudless 2016 · 24.12.2026

Предустановленная обзорная подложка «Спутник» — EOxCloudless by EOX IT Services GmbH (Contains modified Copernicus Sentinel data 2016), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), источник `https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless_3857/default/g/{z}/{y}/{x}.jpg` (в WMTS строка y перед столбцом x). Локальные тайлы z0–6 лежат в `app/data/sentinel/{z}/{x}/{y}.jpg` (5461 тайл, около 31 МБ) и воспроизводятся скриптом `python tools/preinstall.py --max-zoom 6`; при желании можно расширить до z7 (около 110 МБ суммарно) или z8 (около 430 МБ). Версии EOX 2018–2025 годов выходят под CC BY-NC-SA 4.0 и не используются; NASA Blue Marble из приложения удалён. Атрибуция EOX и CC BY выводится на карте, экспорт растров отключён.



## Спутник · Esri World Imagery и Sentinel-2 · 24.12.2026

С 28.12.2026 Esri-режимы убраны из интерфейса «Спутник»: меню выбора режима удалено, старые профили переводятся на Sentinel-2. Описанный ниже механизм остаётся внутренним для диагностических проверок и в пользовательском сценарии не выбирается.

[Esri World Imagery](https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer) — слой «Спутник»: выше 100 км (и начиная с z7) по запросу загружаются тайлы Sentinel-2, на высоте 100 км и ниже — Esri World Imagery до z19 (карта ограничена z16). Водные онлайн-тайлы EOX Sentinel-2 с однотонными синими заглушками или цветовыми швами в открытом океане в режимах «Sentinel-2 и Esri» и «Только Esri» заменяются тайлами Esri World Imagery; при недоступности Esri и в строгом режиме «Только Sentinel-2» используется кадрированный родительский тайл EOX (без обращения к Esri). На обзорных z0–6 остаётся локальная подложка EOX Sentinel-2. Атрибуция Esri, Maxar, Earthstar Geographics и сообщества GIS User Community выводится на карте. Условия Esri ограничивают использование и распространение снимков: перед коммерческим использованием, кэшированием или распространением проверить актуальные условия Esri для World Imagery. Экспорт растра отключён; сервис получает номера запрошенных тайлов и IP-адрес. Для маски водной поверхности используется векторный слой `ocean` из [OpenStreetMap Shortbread v1](https://vector.openstreetmap.org/shortbread_v1/tilejson.json) — © OpenStreetMap contributors, ODbL 1.0; запрашиваются только тайлы видимой области.

## GGC 250m, Topo 1km · Nakarte.me · 24.12.2026

С 28.12.2026 слои удалены из приложения: права на исходные карты не подтверждены.

Публичные тайлы сервиса [Nakarte.me](https://nakarte.me/), исходники слоёв: [wladich/nakarte](https://github.com/wladich/nakarte). Схема TMS: `https://tiles.nakarte.me/ggc250|topo1000/{z}/{x}/{-y}` (y снизу). GGC 250m — карты ГосГИСЦентра (ГГЦ), Topo 1km — топографические карты Генштаба. Покрытие неполное: отсутствующие тайлы (404) заменяются прозрачным тайлом и показывают подложку. Правообладатели и условия распространения исходных карт не подтверждены; до публичного или коммерческого распространения проверить права у первоисточников. Экспорт растров отключён; сервис получает IP-адрес и номера запрошенных тайлов только при выборе слоя.

## Викимапия · Wikimapia · 24.12.2026

С 28.12.2026 слой удалён из приложения.

Тайлы [Wikimapia](https://wikimapia.org/): `https://i0…i15.wikimapia.org/?x={x}&y={y}&zoom={z}`, поддомен вычисляется из координат тайла по правилу сервиса. Данные сообщества Wikimapia распространяются под [CC BY-SA](https://creativecommons.org/licenses/by-sa/3.0/); перед публичным использованием проверить актуальные условия и атрибуцию сервиса. Загружаются только видимые тайлы, экспорт растров отключён.

## Изолинии высот · 24.12.2026

Строятся в браузере из тех же DEM-тайлов Mapzen Terrain Tiles / Mapterhorn (см. раздел «Рельеф»), без дополнительного источника данных. Линии и высоты приблизительные, зависят от разрешения DEM и не являются измерением. Экспорт растров отключён.

## ESA WorldCover 2021 · 24.12.2026

[ESA WorldCover](https://esa-worldcover.org/) 2021 v200, 10 м: ESA WorldCover project 2021 / Contains modified Copernicus Sentinel data (2021) processed by ESA WorldCover consortium. Лицензия [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Слой «ESA WorldCover · 2021» в настройках слоёв загружает видимые тайлы WMS (`https://mapproxy.terrascope.be/mapproxy/service`, Terrascope / VITO Remote Sensing) по запросу, без постоянного кэша и экспорта растров; атрибуция выводится на карте и в диалоге источников. Цветовая легенда — стандартные классы WorldCover (деревья, кустарник, луга, пашня, застройка, голая земля, вода, водно-болотные, мангры, снег/лёд).

## Погода · ECMWF Open Data · 24.12.2026

[ECMWF Open Data](https://www.ecmwf.int/en/forecasts/datasets/open-data) — оперативные прогнозы IFS (0.25° и с 20.10.2026 0.1°) и AIFS Single (0.25°), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) и [ECMWF Terms of Use](https://apps.ecmwf.int/datasets/licences/general/). Разрешены коммерческое использование и распространение с указанием авторства ECMWF. Приложение запрашивает индекс и отдельные поля GRIB2 с `https://data.ecmwf.int/forecasts/` через HTTP Range только при включении слоя; декодированные поля временно кэшируются в IndexedDB профиля приложения (`geoloom-tiles-xyz`) на 10 минут с продлением при использовании и автоматическим удалением неиспользуемых записей (данные не распространяются вместе с приложением). Открытый архив ECMWF Open Data хранит только последние ~12 запусков (около 2–3 суток); временная шкала показывает доступные запуски этого скользящего окна, а не полный исторический архив (для истории нужен отдельный сервис/соглашение ECMWF). Атрибуция «ECMWF Open Data · CC BY 4.0» выводится на карте и в диалоге источников. Прогнозы являются модельными данными и не заменяют официальные предупреждения.

Декодер GRIB2 CCSDS/AEC в `app/weather.js` адаптирован из [GeoLibre grib2-aec.ts](https://github.com/opengeos/GeoLibre/blob/main/packages/plugins/src/plugins/grib2-aec.ts): MIT License, Copyright (c) 2026 Qiusheng Wu. Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions: the above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software. THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND.

## Маршрутизация · OSRM / FOSSGIS · Transitous / MOTIS · 27.12.2026

Построение маршрутов использует публичный HTTP-сервис [FOSSGIS OSRM](https://routing.openstreetmap.de/) (профили `routed-car`, `routed-bike`, `routed-foot`; движок [OSRM](https://project-osrm.org/), BSD-2-Clause) для машины, велосипеда и пешего маршрута, а для общественного транспорта — публичный API [Transitous](https://transitous.org/api/) (MOTIS v2, `https://api.transitous.org/api/v6/plan`; условия и список источников расписаний — [transitous.org/sources](https://transitous.org/sources/)). Если автомобильный, велосипедный или транспортный участок не строится, для него запрашивается пеший маршрут через тот же `routed-foot` того же FOSSGIS OSRM; если и он недоступен, отрезок между точками строится локально по прямой. Профиль «Без тропинок и дорог» строится полностью локально по DEM-тайлам без обращения к маршрутизаторам. Новых источников данных нет. Сервисы получают координаты точек маршрута и IP-адрес только при нажатии пользователем построения маршрута; для общественного транспорта запросы выполняются по парам соседних точек. Данные дорог — © OpenStreetMap contributors, ODbL 1.0; атрибуция выводится в панели маршрута. Публичные сервисы не имеют SLA и могут иметь ограничения по нагрузке: перед публичной или коммерческой сборкой проверить актуальные условия FOSSGIS и Transitous и при необходимости заменить адреса на собственные OSRM/Valhalla/Transitous или коммерческий API с ключом.

## Дополнительные подложки, свои изображения и экспорт карты · 27.12.2026

- **OpenTopoMap** (`https://tile.opentopomap.org/{z}/{x}/{y}.png`) — карта © OpenTopoMap ([CC BY-SA](https://creativecommons.org/licenses/by-sa/3.0/)), данные © OpenStreetMap contributors, рельеф SRTM. Атрибуция выводится на карте и в диалоге источников; экспорт растров отключён.
- **Esri Топо** — с 28.12.2026 слой удалён из приложения вместе с `extraBaseMaps` и Esri-режимами «Спутника»: условия Esri для публичного и коммерческого использования не подтверждены. Исторически использовался `World_Topo_Map` (`server.arcgisonline.com`), только онлайн-просмотр.
- **Свои изображения и импорт.** В «Файл → Импорт в ГИС…» раскрывается подменю типов импорта: «Таблицы и ГИС-файлы…» (существующий мастер) и «Своё изображение на карту…». Раздел «Свои изображения» в панели слоёв показывается только при наличии изображений; настройки задают координаты каждого из четырёх углов (СЗ, СВ, ЮВ, ЮЗ) отдельно по широте и долготе. Свои PNG/JPEG/WebP уменьшаются до 2048 px, хранятся только локально в IndexedDB (`geoloom-images`) и никуда не передаются. Ответственность за права на загруженные изображения несёт пользователь; экспорт карты с такими изображениями формируется локально.
- **Экспорт карты** — PNG-лист (A3/A4/A5/Letter, 150/300 dpi, 7 стилей оформления, сдвиг и масштаб карты в рамке) собирается из текущего кадра карты в памяти браузера, без новых источников данных; экспорт всегда строго севером вверх, камера по умолчанию смотрит строго сверху вниз (есть переключатель на обычный вид с наклоном). При вертикальном виде без рельефа на лист добавляются координатная сетка с подписями и легенда «Высоты». Атрибуция активных видимых источников и рельефа обязательна и полностью выводится на листе. В мастере её нельзя отключить. Источники скрытых слоёв, слоёв вне диапазона масштаба и слоёв с нулевой непрозрачностью исключаются.
- **Правило приложения.** `exportAllowed: false` запрещает выгрузку исходных тайлов и растровых наборов. GeoLoom разрешает сохранить оформленную композицию текущего экранного вида для личного использования с обязательной атрибуцией. Мастер не запрашивает тайлы повышенного разрешения и не предоставляет доступ к исходным файлам поставщиков. Это правило приложения не расширяет права пользователя. Перед публикацией, передачей третьим лицам или коммерческим использованием необходимо проверить условия каждого источника.

## Вода, озёра и батиметрия · 28.12.2026

- **OpenStreetMap Shortbread v1** — подробные слои `water_polygons`, `water_lines`, `water_polygons_labels`, `water_lines_labels` с публичного сервера `https://vector.openstreetmap.org/shortbread_v1/{z}/{x}/{y}.mvt`. Данные © OpenStreetMap contributors, лицензия ODbL 1.0; атрибуция выводится на карте. На мелком обзоре (z2–8 для рек, z2–6 для озёр) остаётся Natural Earth (public domain), затем отображаются подробные данные OSM. Постоянного кэша и экспорта растров нет.
- **HydroLAKES v1.0** — [HydroLAKES](https://www.hydrosheds.org/products/hydrolakes), Messager M.L., Lehner B., Grill G., Nedeva I., Schmitt O. (2016), Nature Communications 7:13603, https://doi.org/10.1038/ncomms13603. Лицензия CC BY 4.0. 1 427 688 полигонов озёр и водохранилищ площадью от 10 га. Слой `hydrolakes` загружает PNG-рендер через публичный сервис UNEP-WCMC ArcGIS MapServer (`https://data-gis.unep-wcmc.org/server/rest/services/Oceanplus/_Global_lake_distribution_of_HydroLAKES_McGill_University/MapServer/export`), без API-ключа, только видимые тайлы; сервис не имеет SLA. В атрибуции указаны HydroLAKES, HydroSHEDS и CC BY 4.0. Глубины и объёмы в исходных таблицах — оценки HydroLAKES.
- **GLOBathy** — Khazaei B., Read L.K., Casali M., Sampson K.M., Yates D.N. (2022), «GLOBathy, the global lakes bathymetry dataset», Scientific Data 9:36, https://doi.org/10.1038/s41597-022-01132-9. Таблица `GLOBathy_basic_parameters` (Figshare 13402070) в API Figshare помечена **CC0 1.0**; в исходном архиве NCAR/DASH указана **CC BY-NC 4.0**. Для слоя используется Figshare-копия (CC0), но перед коммерческим использованием необходимо самостоятельно проверить условия выбранного источника. В сборку включены только производные локальные MVT-тайлы точек (Pour_long/Pour_lat, цвет — Dmax_use_m, оценка максимальной глубины) из `app/data/lake-depth/`; растровые карты GLOBathy (16,7 ГБ, 1,4 млн TIFF) не распространяются. Атрибуция: «GLOBathy · Khazaei et al. (2022) · Figshare CC0 1.0». Это оценка максимальной глубины, а не результат батиметрической съёмки.
- **3D-LAKES v3** — Huang C.H., Zhang S., Shah D. et al. (2025), «3D-LAKES: Three-Dimensional Global Lake and Reservoir Bathymetry from ICESat-2 Altimetry and Landsat Imagery», Scientific Data 12:1625, https://doi.org/10.1038/s41597-025-05911-y; данные Zenodo https://doi.org/10.5281/zenodo.15869612, лицензия **CC BY 4.0** (статья Nature имеет отдельную лицензию CC BY-NC-ND 4.0 и данные ей не покрываются). В сборку включены производные локальные MVT-тайлы точек по `3D-LAKES-ST.csv` и `L1 A-E product.json`: цвет — перепад max−min высоты кривой площадь–высота L1 (метры). Это не полная максимальная глубина и не 3D-растр; трёхмерные карты батиметрии доступны только через Google Earth Engine и в сборку не входят. Атрибуция: «3D-LAKES · Huang et al. (2025) · CC BY 4.0».

## Дополнительные источники · проверка 24.12.2026

- **Natural Earth** — уже в поставке (`data/land.json`, `lakes.json`, `borders.json`, `rivers.json`, загружаются асинхронно; `land.json` на спутниковых подложках не загружается), public domain, атрибуция «Made with Natural Earth».
- **GeoNames** — подписи населённых пунктов и природных объектов в `data/places.json` получены из дампов [GeoNames](https://www.geonames.org/) (`allCountries` и `alternateNamesV2`, русские названия при наличии) скриптом `tools/prepare_places.py`. Лицензия [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), атрибуция «GeoNames · CC BY 4.0».
- **OpenStreetMap** — уже используется через Shortbread v1 (ODbL 1.0), только онлайн-запрос видимого вида с атрибуцией; постоянного кэша и экспорта растров нет.
- **OpenMapTiles schema** — открытая схема (CC BY 4.0) с реализацией BSD; отдельный слой не подключается, приложение использует Shortbread v1.
- **Overture Maps** — Places/Addresses выходят под CDLA Permissive 2.0 и Apache 2.0, Base/Buildings/Divisions/Transportation — под ODbL (атрибуция «© Overture Maps Foundation» обязательна). Официальные PMTiles Overture прямо помечены как предназначенные только для просмотра/инспекции, не для продакшена, без гарантии стабильности слоёв; файлы мест/зданий — десятки-сотни ГБ. В этой сборке Overture не подключён: нужны собственные тайлы или API с соблюдением ODbL и атрибуции.
- **EOX Sentinel-2 cloudless** — в приложении остаётся только слой 2016 года `s2cloudless_3857` (CC BY 4.0). Версии 2018–2025 (CC BY-NC-SA 4.0, только некоммерческое использование) не подключать без отдельной коммерческой лицензии EOX.

## Высоты Айси-Бей, Аляска

[Copernicus DEM GLO-90, AWS](https://registry.opendata.aws/copernicus-dem/), 24.12.2026. [Лицензия](https://dataspace.copernicus.eu/sites/default/files/media/files/2025-06/copernicus_contributing_mission_data_access_v2_cop_dem_licenses.pdf). Числовая сетка в app/data/icy-bay.bin получена из N59 и N60 W142 скриптом tools/icy_bay.py. Высоты интерполированы и округлены до метра.

Icy Bay terrain produced using Copernicus WorldDEM™-90 © DLR e.V. 2010-2014 and © Airbus Defence and Space GmbH 2014-2018 provided under COPERNICUS by the European Union and ESA; all rights reserved.

Лицензиар, участники программы Copernicus и поставщики данных не несут ответственности за Copernicus WorldDEM™-90.

В v14 изменён порядок загрузки локальных данных Natural Earth и спутниковых тайлов. Состав поставляемых данных, атрибуция и разрешения на экспорт не изменились.

## Открытые слои библиотеки · 28.12.2026

Добавлены в библиотеку «Карта и слои» как растровые оверлеи и векторные слои. Все онлайн-источники используют только HTTPS-шаблоны с числовыми z/x/y или bbox видимого тайла, без API-ключей; загружаются только видимые области, стандартный HTTP-кэш WebView2/браузера действует в пределах общего лимита, экспорт растров отключён. Пустые тайлы Macrostrat и JRC Global Surface Water (404) протоколы `macrostrat://` и `gsw://` заменяют прозрачным тайлом; такие ожидаемые 404 не считаются сетевыми ошибками. Публичные сервисы не дают SLA и могут менять условия; перед публичной или коммерческой сборкой повторно проверить условия и точную атрибуцию каждого источника. Файлы `app/data/layer-previews/*.webp` — иллюстративные скриншоты карты Италии с соответствующими слоями, снятые из самого приложения (`tools/capture_layer_previews.py`); они не являются отдельным набором исходных данных, права и атрибуция каждого видимого на них источника сохраняются за его владельцем.

- **OpenTopoMap** — `https://tile.opentopomap.org/{z}/{x}/{y}.png`, z0–17. © OpenStreetMap contributors (ODbL 1.0), SRTM, стиль OpenTopoMap (CC BY-SA 3.0); атрибуция на карте. [opentopomap.org/about](https://opentopomap.org/about).
- **Mapterhorn Imagery** — `https://tiles.mapterhorn.com/imagery/{z}/{x}/{y}.webp` (512 px WebP, z0–16). Атрибуция Mapterhorn и список исходных открытых наборов (Copernicus Sentinel-2, NASA Blue Marble, swisstopo и др.) — [mapterhorn.com/attribution](https://mapterhorn.com/attribution); перед коммерческим использованием сверить лицензии конкретных видимых источников.
- **NASA GIBS · MODIS Terra** — `https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/MODIS_Terra_CorrectedReflectance_TrueColor/default/2024-07-01/GoogleMapsCompatible_Level9/{z}/{y}/{x}.jpg`, проверенный дневной снимок за 01.07.2024, z0–9. NASA EOSDIS GIBS; acknowledgement NASA GIBS/ESDIS; условия NASA и сторонних наборов проверить перед коммерческим распространением.
- **GEBCO** — WMS `https://wms.gebco.net/mapserv`, слой GEBCO_LATEST (GEBCO_2026 Grid). Public domain, коммерческое использование разрешено с указанием источника и DOI; не для навигации. [gebco.net](https://www.gebco.net/).
- **EMODnet Bathymetry** — WMS `https://ows.emodnet-bathymetry.eu/wms`, слой `emodnet:mean_multicolour`, z0–10. Обычно CC BY 4.0; проверить метаданные продукта и условия [EMODnet](https://emodnet.ec.europa.eu/en/terms-use-emodnet-online-services-data-and-data-products); не для навигации.
- **JRC Global Surface Water** — `https://storage.googleapis.com/global-surface-water/tiles2021/occurrence/{z}/{x}/{y}.png`, z0–13, 1984–2021 (v1.4). Source: EC JRC/Google, Pekel et al. (2016), [global-surface-water.appspot.com](https://global-surface-water.appspot.com/); визуализация, не гидрологический расчёт.
- **SoilGrids 2.0** — WMS `https://maps.isric.org/mapserv?map=/map/soc.map`, слой `soc_0-5cm_mean`, z0–10. ISRIC World Soil Information, CC BY 4.0, модельные оценки [soilgrids.org](https://soilgrids.org/).
- **Macrostrat** — `https://tiles.macrostrat.org/carto/{z}/{x}/{y}.png`, z0–14 (пустые тайлы 404 заменяются прозрачными). Macrostrat, CC BY 4.0; цитировать Macrostrat и первоисточники [macrostrat.org](https://macrostrat.org/).
- **ETOPO 2022** — ArcGIS ImageServer `https://gis.ngdc.noaa.gov/arcgis/rest/services/DEM_mosaics/DEM_global_mosaic_hillshade/ImageServer/exportImage`, z0–10. NOAA NCEI ETOPO 2022 Color Shaded Relief, CC0/public domain; не для навигации [ncei.noaa.gov](https://www.ncei.noaa.gov/products/etopo-global-relief-model).
- **DWD ICON** — WMS `https://maps.dwd.de/geoserver/wms`, слой `dwd:Icon_reg025_fd_sl_TOTPREC`, z0–8. Deutscher Wetterdienst, CC BY 4.0 [dwd.de](https://www.dwd.de/EN/ourservices/opendata/opendata.html); модельные прогнозы, не заменяют официальные предупреждения.
- **Köppen–Geiger** — `https://tiles.arcgis.com/tiles/nv4hu30QaS73Lf3E/arcgis/rest/services/Beck_CurrentKoeppenClimates/MapServer/tile/{z}/{y}/{x}`, z1–7. Beck et al. (2018), CC BY 4.0; сторонний хостинг ArcGIS Online без SLA [gloh2o.org/koppen](https://www.gloh2o.org/koppen).
- **WorldPop 1 км** — ArcGIS ImageServer `https://worldpop.arcgis.com/arcgis/rest/services/WorldPop_Total_Population_1km/ImageServer/exportImage`, z0–10. WorldPop, University of Southampton, CC BY 4.0 [worldpop.org](https://www.worldpop.org/); оценки численности, не использовать для слежки и дискриминации.
- **OurAirports** — локальный файл `app/data/airports.json` (9 263 аэропорта с регулярным сообщением или кодом IATA), собран скриптом `tools/prepare_airports.py` из публичного CSV [OurAirports](https://ourairports.com/data/) (public domain / Unlicense). Справочник, не оперативная сводка.
- **USGS Earthquakes** — живой GeoJSON `https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/2.5_week.geojson` (M2.5+ за 7 дней), запрашивается только при включённом слое. USGS Earthquake Hazards Program, public domain; не система предупреждения [earthquake.usgs.gov](https://earthquake.usgs.gov/earthquakes/feed/v1.0/geojson.php).

Не подключены в этой версии: OpenFreeMap, Protomaps, собственный Shortbread/OpenMapTiles, Overture, сырой Sentinel, Landsat 8/9, GMW, RGI, RESOLVE Ecoregions, Dynamic World, CGLS-LC100, HydroRIVERS, MERIT Hydro, ERA5, NOAA GFS, CHELSA, GHSL, Kontur, World Bank, geoBoundaries, Overture Places, NASA FIRMS (API требует MAP_KEY). Для них нужны PMTiles или собственные векторные пайплайны, мозаики, ключи либо нет публичного тайлового сервиса; Copernicus DEM и Mapterhorn Terrain уже используются как DEM для рельефа и изолиний.

Сведения об источниках в интерфейсе доступны через «Карта и слои» → «Источники».

## Легенды слоёв · 28.12.2026

Цвета, пороги и подписи легенд проверены по официальным сервисам источников и сохранены локально в `app/layer-legends.js`; в рантайме легенды из внешних сервисов не загружаются.

- **EMODnet Bathymetry** — `GetLegendGraphic` WMS для `emodnet:mean_multicolour`, нелинейная шкала 0–6000 м (CC BY 4.0, условия EMODnet).
- **DWD ICON** — `GetStyles` GeoServer для `dwd:Icon_reg025_fd_sl_TOTPREC`, SLD ColorMap из 22 классов 0.1–500 мм (Deutscher Wetterdienst, CC BY 4.0).
- **SoilGrids 2.0** — `GetLegendGraphic` WMS для `soc_0-5cm_mean`: 33 ступени 0–4471 dg/kg, в интерфейсе переведены в г/кг (ISRIC, CC BY 4.0).
- **Köppen–Geiger** — `Beck_CurrentKoeppenClimates/MapServer/legend`: 28 именованных классов и цветов (Beck et al., 2018, CC BY 4.0).
- **WorldCover 2021** — официальная палитра 11 классов (ESA WorldCover, CC BY 4.0).
- **Macrostrat** — `/api/v2/defs/intervals?timescale_id=13&true_colors=true`: цвета эр для упрощённой шкалы возраста пород (Macrostrat, CC BY 4.0).
- **OpenTopoMap** — компактная выжимка по официальной легенде `opentopomap.org/about#legende`; ссылка на полную легенду открывается на сайте источника (стиль OpenTopoMap, CC BY-SA 3.0).
- **JRC Global Surface Water** — легенда построена по фактическим тайлам `tiles2021/occurrence` сервиса `storage.googleapis.com/global-surface-water`: синий с переменной прозрачностью; справочник Data Users Guide v5 описывает исходную схему occurrence отдельно (EC JRC/Google, Pekel et al., 2016).
- **WorldPop** — диапазон 0…672 315 из метаданных ImageServer; цветовая шкала соответствует фактическому `exportImage` (фиолетовый градиент), а не тестовому `legend`-эндпоинту (WorldPop, University of Southampton, CC BY 4.0).
- **GEBCO и ETOPO 2022** — качественные шкалы по фактическому рендеру слоёв: WMS GEBCO возвращает пустую `GetLegendGraphic`, ETOPO ImageServer — только RGB-сводку (условия GEBCO / NOAA NCEI).
- **ECMWF Open Data** — диапазоны и палитры берутся из локальных `WEATHER_LAYERS` и `ColorLibrary` (ECMWF Open Data, CC BY 4.0).
- **OpenStreetMap, USGS Earthquakes, OurAirports, HydroLAKES, GLOBathy, 3D-LAKES** — образцы соответствуют локальным стилям карты и существующим условиям источников; полные сведения о правах приведены выше.

## Аудит каталога 1.0.9 Development

| Поставщик | Результат и условие выпуска |
|---|---|
| [EOX](https://maps.eox.at/) | Для коммерческой сборки подтверждена мозаика 2016 с авторством EOX, уведомлением о модифицированных данных Copernicus и CC BY 4.0. Новые мозаики с NC не включать. |
| [Esri](https://support.esri.com/en-us/knowledge-base/what-is-the-correct-way-to-cite-an-arcgis-online-basemap-000012040) | World Imagery остаётся в Development. Для коммерческой поставки нужно подтвердить права на сервис, экспорт и кэш либо заменить источник. Атрибуция поставщиков не даёт разрешения. |
| [OSM](https://operations.osmfoundation.org/policies/vector/) | Для Shortbread разделять ODbL и условия хостинга. Показывать кредит, сохранять URL в PNG, соблюдать политику HTTP-кэша, не делать массовую загрузку. Для офлайна нужен отдельный источник. |
| [Mapterhorn](https://mapterhorn.com/faq/), [Mapzen](https://github.com/tilezen/joerd/blob/master/docs/attribution.md), [Copernicus DEM](https://documentation.dataspace.copernicus.eu/APIs/SentinelHub/Data/DEM/resources/license/License-COPDEM-30.pdf) | Сохранять ссылки на поставщиков рельефа. Для GLO-30 проверять дословное уведомление отдельно для исходных и преобразованных данных. |
| [WorldCover](https://esa-worldcover.org/en/data-access), [ECMWF](https://confluence.ecmwf.int/pages/viewpage.action?pageId=304236627) | CC BY 4.0. Сохранять авторство проекта, год версии и указание на преобразование. Для ECMWF сверять также условия доставки прогноза. |
| [GEBCO](https://www.gebco.net/data-products/gebco-web-services/web-map-service), [EMODnet](https://emodnet.ec.europa.eu/en/terms-use-emodnet-online-services-data-and-data-products) | Указывать точный выпуск DTM, поставщика и DOI, где есть. GEBCO_LATEST может поменять выпуск без изменения URL. Батиметрические слои не предназначены для навигации. |
| [JRC](https://global-surface-water.appspot.com/download), [SoilGrids](https://docs.isric.org/globaldata/soilgrids/SoilGrids_faqs_02.html), [WorldPop](https://www.worldpop.org/faq/) | Сохранять кредит EC JRC/Google и ссылку на работу Pekel et al. Для SoilGrids и WorldPop сохранять атрибуцию автора и версии. Условия сторонних WMS и ImageServer проверяются отдельно. |
| [Macrostrat](https://tiles.macrostrat.org/), [HydroLAKES](https://www.hydrosheds.org/products/hydrolakes) | Macrostrat требует ссылаться и на исходные карты там, где применимо. CC BY 4.0 для базы HydroLAKES не подтверждает права на сторонний рендер UNEP-WCMC. |
| [OpenTopoMap](https://opentopomap.org/about), [DWD](https://www.dwd.de/copyright), [Köppen–Geiger](https://www.gloh2o.org/koppen) | Для OpenTopoMap соблюдать атрибуцию и CC BY-SA для адаптаций карт. Для DWD и Beck et al. сверять версию и канал доставки. |
| [Natural Earth](https://www.naturalearthdata.com/about/terms-of-use/), [OurAirports](https://ourairports.com/data/), [USGS](https://earthquake.usgs.gov/earthquakes/feed/v1.0/index.php) | Natural Earth и OurAirports доступны как общественное достояние. Сохранять добровольный кредит и источник данных USGS. |
| [GLOBathy](https://doi.org/10.6084/m9.figshare.13402070), [3D-LAKES](https://zenodo.org/records/15869612) | Для GLOBathy есть расхождение CC0 на Figshare и CC BY-NC в карточке NCAR. Уточнить до коммерческой поставки. Для 3D-LAKES фиксировать конкретное издание и происхождение рассчитанных глубин. |
| [NASA GIBS](https://nasa-gibs.github.io/gibs-api-docs/), [NOAA Mosaic](https://www.ncei.noaa.gov/products/etopo-global-relief-model), [GeoNames](https://www.geonames.org/) | Сохранять кредиты конкретных продуктов MODIS и VIIRS. ETOPO 2022 и DEM Global Mosaic являются разными продуктами. Для GeoNames сохранять CC BY 4.0. |

Новых источников в каталог не добавлено. OpenFreeMap разрешает коммерческое использование, но для интеграции ещё нужно проверить атрибуцию, режим кэша и экспорт. Для локальных наборов Natural Earth подходит доставка вместе с приложением.

### Свои слои

Библиотека слоёв → «Свой слой». Поддерживаются растровые HTTPS XYZ и TMS с CORS (для TMS используйте {-y}), включая тайловые API с публичным ключом в параметре URL. Шаблон сохраняется целиком в локальном профиле. Держите секретные ключи на серверной стороне. Заголовки авторизации, WMS и TileJSON не поддерживаются в этой форме. Тест использует подмену HTTPS-ответов в Edge и проверяет отправленный URL, кредиты, перезагрузку, экспорт PNG и удаление. Для живого API дополнительно проверяются CORS и условия выбранного поставщика.

### Легенды и настройки тайлов

В «Свой слой» можно импортировать страницу PDF как изображение легенды. Документ обрабатывается локально с помощью PDF.js 5.4.624 ([Apache License 2.0](../app/vendor/pdfjs/LICENSE)). В слое сохраняется только выбранная отрисованная страница. В редакторе экспорта кнопка «Редактор легенды» открывает холст с фигурами, текстом и изображениями. Флажок «Использовать в экспорте» включает этот холст вместо автоматически собранной легенды. По умолчанию остаётся автоматическая легенда.

Размер тайла задаёт сетку источника. Минимальный и максимальный зум определяют уровни, которые сервер действительно отдаёт. Положительное смещение детализации запрашивает более подробные тайлы при том же масштабе. Если максимальный уровень уже достигнут, GeoLoom увеличивает последний доступный тайл. Переход 0 мс отключает смешивание, а «Чёткие пиксели» отключают линейную интерполяцию.

## Кандидаты для батиметрии озёр

- [Open Waters Seascape](https://github.com/openwatersio/seascape) публикует отдельные TileJSON для векторных изобат, отметок глубин и DEM Terrarium. В [каталоге исходников](https://github.com/openwatersio/seascape/blob/main/sources/README.md) есть Великие озёра и Тахо. Публикуемые тайлы заявлены под CC BY 4.0 с атрибуцией компиляции и исходников. Для GeoLoom нужен отдельный векторный или DEM-источник. Морские и озёрные данные могут иметь разные вертикальные отсчёты.
- [NOAA NCEI Great Lakes Bathymetry](https://www.ncei.noaa.gov/products/great-lakes-bathymetry) содержит батиметрические сетки и карты Великих озёр на основе промеров. При локальной подготовке тайлов фиксировать выпуск, атрибуцию и вертикальный отсчёт каждого озера.
- [Syke Lake and River Depth Profiles](https://www.syke.fi/en/environmental-data/downloadable-spatial-datasets) предлагает линии и полигоны глубин для Финляндии. Предпочтителен импорт исходного набора. Для постоянной интеграции веб-сервисов отдельно сверить [условия API](https://www.syke.fi/en/environmental-data/open-web-services/web-map-services).
- [swissBATHY3D](https://www.swisstopo.admin.ch/en/height-model-swissbathy3d) содержит измеренные модели дна отдельных швейцарских озёр. Многие сетки имеют шаг 1 м. Значения являются отметками высоты. Для получения глубины нужна отметка водной поверхности в той же системе.
- [3D-LAKES](https://zenodo.org/records/13107867) публикует модельные данные для 510 530 озёр и водохранилищ под CC BY 4.0. В GeoLoom уже есть слой оценок 3D-LAKES. Превращение полного набора в отдельный слой глубин требует подготовки растров. GLOBathy также моделирует глубины, а HydroLAKES даёт в основном контуры и сводные параметры.
- [Tellus](https://github.com/Yucareux/Tellus/blob/main/README.md) указывает Open Waters для океанического дна и Overture Maps для геометрии внутренних вод. Отдельный глобальный источник промеров озёр в документации не найден. Дополнительные кандидаты из Tellus — высота полога леса ETH Global Canopy Height 2020, экорегионы RESOLVE и температура моря NOAA OISST. Для каждого отдельно проверяется канал доставки.

Для библиотеки были проверены, затем по запросу удалены изобаты озера Мичиган (NOAA NCCOS, слой 19, кредит NOAA NGDC/GLERL) и региональная модель глубин озера Верхнее (NOAA NCCOS, слой 22, кредит NOAA GLERL/NOS и Canadian Hydrographic Service). NOAA публикует эти карты для просмотра. Метаданные NCEI для озера Верхнее требуют цитирования и не указывают дополнительных ограничений использования. На обоих сервисах проверены непустые PNG и CORS. Эти источники остаются описаны для справки. Экспорт и навигационное использование не заявлены.

### Добавление веб-тайлов и ГИС-файлов

В библиотеке «Свой слой» предлагает веб-тайлы, локальное изображение и ГИС-файл. Последние два пункта используют штатные импорты GeoLoom. Для границ из QGIS подойдут GeoJSON, GeoPackage и ZIP с Shapefile. PNG, JPEG и WebP можно привязать к карте как растровый объект.

Для веб-тайлов форма принимает XYZ, TMS и QuadKey. Адрес стиля Bing Aerial разрешается в шаблон тайлов, а источник core-sat.maps.yandex.net автоматически помечается EPSG:3395; GeoLoom пересчитывает строки тайла в EPSG:3857. Можно явно выбрать схему и проекцию и проверить тестовый тайл около центра карты. Произвольные HTTPS-адреса по-прежнему требуют CORS. Провайдерские спутниковые источники не встроены в каталог. Официальное создание и обновление сессии Google Maps Platform в этой форме не реализовано, а права на стороннюю доставку и коммерческое использование URL следует проверять самостоятельно.

## Объёмная карта
[OpenFreeMap](https://openfreemap.org/) · © [OpenMapTiles](https://openmaptiles.org/) · данные © [участники OpenStreetMap](https://www.openstreetmap.org/copyright) (ODbL). Используются контуры зданий и лесов. Геометрия моделей достопримечательностей создана в GeoLoom. Превью отображают карту GeoLoom с подложкой Esri World Imagery и данными OpenStreetMap.
