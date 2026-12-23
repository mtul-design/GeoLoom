# Project agent memory

## Project overview

- GeoLoom — офлайн-ориентированный настольный атлас для Windows: глобус и карты Natural Earth/Blue Marble/Sentinel-2, библиотека меток и путей, 3D-рельеф.

## Stack

- .NET 9 WinForms + WebView2, интерфейс на MapLibre GL JS 5.15.0 (локально в `MVP/app/vendor`).

## Commands

- Сборка и установка рабочей версии из корня: `dotnet publish MVP/desktop/GeoLoom.csproj -c Release -o MVP/GeoLoom`.
- Запуск: `MVP/GeoLoom/GeoLoom.exe` (или ярлык GeoLoom); `MVP/app/GeoLoom.cmd` запускает этот же exe.
- QA: `MVP/GeoLoom/GeoLoom.exe --qa`, успешный заголовок окна — `Atlas QA Don`.

## Architecture decisions

- Исходники интерфейса лежат в `MVP/app`, публикация копирует их в `MVP/GeoLoom/app`.
- Настройки/слои/вид хранятся в localStorage профиля WebView2: `%LOCALAPPDATA%/GeoLoom/Desktop` (QA — `DesktopTests`).

## Git workflow

- После завершения проверенной задачи коммитить изменения в git и пушить в `origin/main`, если remote доступен; не оставлять завершённую работу незакоммиченной.
- В итоговом ответе указывать хеши коммитов; если push не удался — оставить локальный коммит и назвать причину.

## Recurring mistakes

- После изменения файлов в `MVP/app` обязательно перепубликовать в `MVP/GeoLoom` и перезапустить приложение: старый exe и `GeoLoom/app` не подхватывают новые JS/HTML (из-за этого 3D-рельеф не появлялся в запущенной сборке).
