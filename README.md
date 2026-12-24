# GeoLoom

Настольный атлас для Windows на MapLibre GL JS и WebView2. Обзорная подложка EOX Sentinel-2 2016 (z0–6) предустановлена в приложении; при приближении «Спутник» и «Гибрид» догружают Sentinel-2 и Esri World Imagery. Светлая и тёмная карты используют OpenStreetMap. Можно включить 3D-рельеф, ночные огни, звёздное небо и Луну, сохранить метки, линии, фигуры и пути, перенести их через GeoJSON.

## Установка на Windows

Готовый установщик `GeoLoom-Setup-<версия>.exe` публикуется в [GitHub Releases](https://github.com/mtul-design/GeoLoom/releases/latest).

- Установка выполняется для текущего пользователя в `%LOCALAPPDATA%\Programs\GeoLoom`; права администратора не нужны.
- .NET и Microsoft Edge WebView2 Runtime отдельно устанавливать не нужно. Если WebView2 Runtime отсутствует, установщик скачает и установит его (в этот момент нужен интернет); далее Runtime обновляется Microsoft.
- Для онлайн-слоёв (детальные снимки, OSM, DEM, погода) нужен интернет. Встроенные обзорные тайлы z0–6, Natural Earth и звёздное небо работают без сети.
- Установщик пока не подписан, поэтому SmartScreen может показать «Неизвестный издатель». Нажмите «Подробнее» → «Выполнить в любом случае».
- Профиль пользователя `%LOCALAPPDATA%\GeoLoom\Desktop` сохраняется при обновлении и удалении программы.

## Сборка из корня репозитория

Для сборки нужен Windows x64 и .NET 10 SDK; NuGet должен быть доступен при первой сборке. Подготовленные карты, шрифты и MapLibre уже включены в проект.

```powershell
dotnet publish MVP/desktop/GeoLoom.csproj -c Release -r win-x64 --self-contained true -o MVP/GeoLoom
.\MVP\GeoLoom\GeoLoom.exe
```

Сборка установщика (сам скачает NSIS 3.11 и WebView2 Evergreen Bootstrapper, если их нет; результат — `MVP/artifacts/GeoLoom-Setup-<версия>.exe`):

```powershell
powershell -ExecutionPolicy Bypass -File MVP/desktop/build-installer.ps1 -Version 1.0.0
gh release create v1.0.0 MVP/artifacts/GeoLoom-Setup-1.0.0.exe --title "GeoLoom 1.0.0" --notes "Установщик GeoLoom 1.0.0"
```

Запуск `.\MVP\GeoLoom\GeoLoom.exe --qa` проверяет мышь, темы, поиск, библиотеку, слои и переход к Дону. Успешный сценарий заканчивается заголовком «Atlas QA World». Тестовый профиль отдельный, его данные перезаписываются при проверке.

- [Обновление и ошибки запуска](MVP/README.md#после-обновления)
- [Работа с приложением](MVP/README.md)
- [Условия использования данных](MVP/LICENSES.md)
- [История разработки](MVP/PROGRESS.md)

Личные метки и пути хранятся в профиле приложения на компьютере. Для переноса используйте GeoJSON. Обзорные карты не предназначены для точной навигации. 3D-долина в MVP/prototype — отдельный графический эксперимент.
