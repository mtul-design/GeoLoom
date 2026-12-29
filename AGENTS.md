# GeoLoom

## Рабочая версия GeoLoom

- **Основная локальная сборка GeoLoom 1.0.8-rc.1** · Код `60b4026` объединяет экспорт и слои `c41feea` с оптимизацией `ae43adb`. Рабочая ветка `main`, каталог `W:\ВАЖНОЕ\AI projects\GeoLoom-optimization`.
- Ярлык **GeoLoom** на рабочем столе открывает `W:\ВАЖНОЕ\AI projects\GeoLoom-optimization\GeoLoom\GeoLoom.exe`. Сборка использует ANGLE D3D11 и прежний профиль RC1 `%LOCALAPPDATA%\GeoLoom\UnifiedRC1`. Ключ `--safe` включает автоматический выбор графики, `--vulkan` запускает экспериментальный режим.
- Перед работой сверь ветку, состояние Git и [бэклог версий](docs/BACKLOG.md). Там указаны текущая сборка, ярлык, профили и резервный запуск.

**Использование скилла ADE (Autonomous Development Engineer) обязательно для всех задач в этом проекте.** Правило действует во всех подкаталогах.

В начале каждой сессии прочитай `SKILL.md` скилла `ade` и следуй его инструкциям. Если скилл отсутствует в списке доступных, проверь локальный путь `~/.codex/skills/ade/SKILL.md`.

Соразмеряй планирование, проверки и документацию с масштабом задачи. При возобновлении работы сверяй записи в `PROGRESS.md`, если он есть, с текущим состоянием проекта.

После завершения проверенной задачи обязательно закоммить изменения в git и отправь коммиты в `origin`, если remote доступен. Не оставляй завершённую работу незакоммиченной; в итоговом ответе указывай хеши коммитов. Если push не удался, оставь локальный коммит и явно напиши причину.

ТЗ на пользовательские слои, измерения и редактор 2D/3D хранится в [docs/superpowers/specs](docs/superpowers/specs/2026-12-26-gis-editor-design.md). Статус реализации см. в [docs/PROGRESS.md](docs/PROGRESS.md).

## Рабочие команды редактора

Настольный атлас Windows, .NET 10 WinForms, WebView2, MapLibre GL JS 5.15. [Паспорт и запуск](README.md), [план](docs/PLAN.md), [модули и ограничения](docs/ARCHITECTURE.md), [инструкция](docs/README.md).

- app/ содержит локальный клиент и данные. Изменения ресурсов синхронизируй в index.html и qa.html. Не добавляй CDN и сторонний JS. Не изменяй снимки истории на месте. Запись только через project.js, прежние ключи не удалять. Не журналируй личные данные и пути выгрузки.
- desktop/ содержит хост и адаптеры Exchange. Проверяй источник сообщения, размеры, CRS и геометрию до записи. Сборка из корня через dotnet publish desktop/GeoLoom.csproj -c Release -o GeoLoom, запуск .\GeoLoom\GeoLoom.exe --qa в DesktopTests.
- tests/ и tools/ содержат проверки. Node 24, Python 3.12 с Pillow, Playwright и Edge. Запускай по очереди python tools/test_editor.py, test_gestures.py, test_palette.py, test_geometry.py, test_analysis.py, test_exchange.py, test_review.py, test_regressions.py и test_startup.py из tools/. Дополнительно node --test tests/analysis.test.js tests/geometry.test.cjs и dotnet run --project tests/exchange после создания примеров test_exchange.py. QGIS нужен только для tools/test_exchange_qgis.py. Проверяй синтаксис через node --check и git diff --check.
- Ветки реализации отдельные. Слияние в main и выпуск выполняй только по явному поручению пользователя. Сборку, профиль и artifacts/ не коммитить.
