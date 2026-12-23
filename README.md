# GeoLoom

Настольный офлайн-атлас для Windows. MapLibre GL JS рисует глобус и обзорные карты Natural Earth внутри приложения WinForms с WebView2.

## Сборка из корня репозитория

Для Windows x64 нужны .NET 9 SDK, .NET Desktop Runtime 9 и Microsoft Edge WebView2 Runtime. При первой сборке требуется доступ к NuGet. Подготовленные карты, шрифты и MapLibre уже включены в проект.

```powershell
dotnet publish MVP/desktop/GeoLoom.csproj -c Release -o MVP/GeoLoom
.\MVP\GeoLoom\GeoLoom.exe
```

Запуск тестового профиля командой ` .\MVP\GeoLoom\GeoLoom.exe --qa ` проверяет мышь, темы, поиск, библиотеку, слои и переход к Дону. Успешный сценарий заканчивается заголовком «Atlas QA Don». Тестовый профиль отдельный, его данные перезаписываются при проверке.

- [Работа с приложением](MVP/README.md)
- [Условия использования данных](MVP/LICENSES.md)
- [История разработки](MVP/PROGRESS.md)

Личные метки и пути хранятся в профиле приложения на компьютере. Для переноса используйте GeoJSON. Обзорные карты не предназначены для точной навигации. 3D-долина в MVP/prototype — отдельный графический эксперимент.
