# GeoLoom

## Каноническая рабочая копия

- Новые задачи веди в этой копии: `W:\ВАЖНОЕ\AI проекты\GeoLoom-optimization`, ветка `main` (объединённые ГИС-редактор и оптимизация).
- Публикация и ярлыки рабочего стола/меню «Пуск» указывают на `GeoLoom\GeoLoom.exe` в этой копии.
- Старые копии `..\GeoLoom` и `..\GeoLoom-gis-resume` не используй по умолчанию без явной просьбы пользователя.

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

## Проверка рельефа

`rtk bypass python tools/perf_terrain.py --runs 5 --seconds 20` запускает локальный сценарий Edge с тестовыми данными. Проверять отдельно от других графических тестов. События карты не измеряют показ кадров дисплеем.

Для парного сравнения штатной и новой линейки используйте `rtk bypass python tools/perf_terrain.py --runs 5 --seconds 5 --compare --check-scale`. Флаг `--check-scale` выбирает режим full и проверяет точность после завершения движения. Проверка метрик — `rtk bypass python tools/test_perf_terrain.py`.

Тестовую сборку создавайте через `dotnet publish desktop/GeoLoom.csproj -c Release -r win-x64 --self-contained true -p:RenderLab=true -o artifacts/render-lab/host`. Только для этой сборки каждый запуск получает отдельный подкаталог `profiles/<guid>` рядом с EXE, включая журналы. Не распространять этот каталог. Профили остаются локально. Штатные пути Desktop и DesktopTests действуют в обычной публикации.

Для проверки стабильности спутниковых снимков на 3D-рельефе выполните `rtk bypass python tools/test_terrain_imagery.py`. Сценарий и ограничения описаны в [отчёте по рельефу и снимкам](docs/TERRAIN_IMAGERY_REPORT.md).

## Измерения RenderLab

Только в отдельной публикации с RenderLab=true доступны встроенные сценарии tools/render_lab. Из корня запускать последовательно, на тестовом компьютере с активным окном. Команда для короткого диагностического прогона после публикации в artifacts/render-lab/terrain-v3-base — rtk bypass python tools/render_lab/run.py --seconds 6 --trace --present. Нужна сеть для штатных публичных источников. Параметр --present использует локальный проверенный PresentMon 2.6.1 x64 при наличии. Ряд показов цепочки может включать интерфейс. Не выдавать его за FPS карты. Профили, CSV и JSONL оставлять вне Git. Проверки без графики — rtk bypass python -m unittest discover -s tests/render_lab и rtk bypass node --test tests/render_lab/route.test.cjs.
