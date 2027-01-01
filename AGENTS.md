# GeoLoom

## Рабочая версия GeoLoom

- **Основная локальная сборка GeoLoom 2027-01-02** · Профиль `Development`, ветка `main`, каталог `W:\ВАЖНОЕ\AI projects\GeoLoom-optimization`.
- Ярлыки на рабочем столе и в меню «Пуск» открывают `W:\ВАЖНОЕ\AI projects\GeoLoom-optimization\GeoLoom\GeoLoom.exe`. Для отката сохранена a841656 в artifacts\GeoLoom-a841656 и 1.0.8 в artifacts\GeoLoom-1.0.8. Более ранние копии — 1.0.7 в `GeoLoom-backup-before-RC1` и 1.0.8 RC1 в `artifacts\RC1-60b4026`.
- Перед работой сверь ветку, состояние Git и [бэклог версий](docs/BACKLOG.md). Там указаны текущая сборка, ярлык, профили и резервный запуск.

**Использование скилла ADE (Autonomous Development Engineer) обязательно для всех задач в этом проекте.** Правило действует во всех подкаталогах.

В начале каждой сессии прочитай `SKILL.md` скилла `ade` и следуй его инструкциям. Если скилл отсутствует в списке доступных, проверь локальный путь `~/.codex/skills/ade/SKILL.md`.

Соразмеряй планирование, проверки и документацию с масштабом задачи. При возобновлении работы сверяй записи в `PROGRESS.md`, если он есть, с текущим состоянием проекта.

После завершения проверенной задачи обязательно закоммить изменения в git и отправь коммиты в `origin`, если remote доступен. Не оставляй завершённую работу незакоммиченной; в итоговом ответе указывай хеши коммитов. Если push не удался, оставь локальный коммит и явно напиши причину.

ТЗ на пользовательские слои, измерения и редактор 2D/3D хранится в [docs/superpowers/specs](docs/superpowers/specs/2026-12-26-gis-editor-design.md). Статус реализации см. в [docs/PROGRESS.md](docs/PROGRESS.md).

## Рабочие команды редактора

Настольный атлас Windows, .NET 10 WinForms, WebView2, MapLibre GL JS 5.15. [Паспорт и запуск](README.md), [план](docs/PLAN.md), [модули и ограничения](docs/ARCHITECTURE.md), [инструкция](docs/README.md).

- app/ содержит локальный клиент и данные. Изменения ресурсов синхронизируй в index.html и qa.html. Не добавляй CDN и сторонний JS. Не изменяй снимки истории на месте. Запись только через project.js, прежние ключи не удалять. Не журналируй личные данные и пути выгрузки.
- desktop/ содержит хост и адаптеры Exchange. Проверяй источник сообщения, размеры, CRS и геометрию до записи. Сборка из корня через dotnet publish desktop/GeoLoom.csproj -c Release -r win-x64 --self-contained true -p:UpdateChannel=Development -o GeoLoom, запуск .\GeoLoom\GeoLoom.exe --qa в DesktopTests.
- tests/ и tools/ содержат проверки. Node 24, Python 3.12 с Pillow, Playwright и Edge. Запускай по очереди python tools/test_editor.py, test_gestures.py, test_palette.py, test_geometry.py, test_analysis.py, test_exchange.py, test_review.py, test_regressions.py и test_startup.py из tools/. Дополнительно node --test tests/analysis.test.js tests/geometry.test.cjs и dotnet run --project tests/exchange после создания примеров test_exchange.py. QGIS нужен только для tools/test_exchange_qgis.py. Проверяй синтаксис через node --check и git diff --check.
- Ветки реализации отдельные. Слияние в main и выпуск выполняй только по явному поручению пользователя. Сборку, профиль и artifacts/ не коммитить.

## Ветка camera-integrations

Тестовая версия изолирована от основной. Сборка и подпись описаны в [UPDATES](docs/UPDATES.md). Подключение MCP описано в [MCP](docs/MCP.md). Для REST используйте [API](docs/API.md) и docs/openapi.json. Проверяйте новые команды на стороне хоста и редактора, добавляйте права явно. Для запуска tests/integrations нужен .NET 10 с ASP.NET Core. Секреты, профили, сборки и временные ключи не добавлять в Git.

## Основная сборка и 3D-мир
После согласованного слияния в main обновляй постоянный каталог GeoLoom автономной сборкой .NET 10 win-x64. Проверь coreclr.dll, запуск WebView2 и обе ссылки. Не меняй цель на датированные сборки. app/world3d.js отвечает за объёмные слои. Проверка через python tools/test_world3d.py.
