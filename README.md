# GeoLoom

Настольный атлас для Windows на MapLibre GL JS и WebView2. Обзорная подложка EOX Sentinel-2 2016 (z0–6) предустановлена в приложении; при приближении «Спутник» и «Гибрид» догружают Sentinel-2 и Esri World Imagery. Светлая и тёмная карты используют OpenStreetMap. Можно включить 3D-рельеф, ночные огни, звёздное небо и Луну, сохранить метки, линии, фигуры и пути, перенести их через GeoJSON.

## Установка на Windows

Готовый установщик `GeoLoom-Setup-<версия>.exe` публикуется в [GitHub Releases](https://github.com/mtul-design/GeoLoom/releases/latest).

- Установка выполняется для текущего пользователя в `%LOCALAPPDATA%\Programs\GeoLoom`; права администратора не нужны.
- .NET и Microsoft Edge WebView2 Runtime отдельно устанавливать не нужно. Если WebView2 Runtime отсутствует, установщик скачает и установит его (в этот момент нужен интернет); далее Runtime обновляется Microsoft.
- Для онлайн-слоёв (детальные снимки, OSM, DEM, погода) нужен интернет. Встроенные обзорные тайлы z0–6, Natural Earth и звёздное небо работают без сети.
- Установщик пока не подписан, поэтому SmartScreen может показать «Неизвестный издатель». Нажмите «Подробнее» → «Выполнить в любом случае».
- Профиль пользователя `%LOCALAPPDATA%\GeoLoom\Desktop` сохраняется при обновлении и удалении программы.

## Запуск локальной сборки

Из корня репозитория запустите `.\GeoLoom\GeoLoom.exe` или `.\app\GeoLoom.cmd`. Обе команды открывают одну сборку. Если EXE отсутствует, выполните сборку по инструкции ниже.

Ярлык от установщика может открывать другую копию в `%LOCALAPPDATA%\Programs\GeoLoom`. Чтобы проверить, какую версию вы запустили, выполните в PowerShell `Get-Process GeoLoom | Select-Object Path`. [Как обновить локальную сборку](docs/DESKTOP.md#локальная-сборка).

## Сборка из корня репозитория

Для сборки нужен Windows x64 и .NET 10 SDK; NuGet должен быть доступен при первой сборке. Подготовленные карты, шрифты и MapLibre уже включены в `app/`.

```powershell
dotnet publish desktop/GeoLoom.csproj -c Release -r win-x64 --self-contained true -o GeoLoom
.\GeoLoom\GeoLoom.exe
```

Сборка установщика (сам скачает NSIS 3.11 и WebView2 Evergreen Bootstrapper, если их нет; результат — `artifacts/GeoLoom-Setup-<версия>.exe`):

```powershell
powershell -ExecutionPolicy Bypass -File desktop/build-installer.ps1 -Version 1.0.0
gh release create v1.0.0 artifacts/GeoLoom-Setup-1.0.0.exe --title "GeoLoom 1.0.0" --notes "Установщик GeoLoom 1.0.0"
```

Запуск `.\GeoLoom\GeoLoom.exe --qa` проверяет мышь, темы, поиск, библиотеку, слои и переход к Дону. Успешный сценарий заканчивается заголовком «Atlas QA Don». Тестовый профиль отдельный, его данные перезаписываются при проверке.

## Структура репозитория

- `app/` — интерфейс приложения (HTML/CSS/JS, данные, шрифты, локальный MapLibre);
- `desktop/` — хост WinForms/WebView2, проект сборки и NSIS-установщик;
- `tools/` — тесты, замеры и служебные скрипты;
- `docs/` — описание продукта, архитектура, лицензии и история разработки;
- `brand/` — иконки и исходники бренда; `archive/mvp/` — материалы раннего прототипа;
- `perf/` — сохранённые замеры производительности; `tests/` — тесты C#-хоста.

- [Обновление и ошибки запуска](docs/README.md#после-обновления)
- [Работа с приложением](docs/README.md)
- [Архитектура](docs/ARCHITECTURE.md)
- [Условия использования данных](docs/LICENSES.md)
- [История разработки](docs/PROGRESS.md)

Личные метки и пути хранятся в профиле приложения на компьютере. Для переноса используйте GeoJSON. Обзорные карты не предназначены для точной навигации. 3D-долина в `archive/mvp/prototype` — отдельный графический эксперимент.
