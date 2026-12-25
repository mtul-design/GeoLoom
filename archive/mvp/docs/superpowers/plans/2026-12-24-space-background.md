# Ночное небо и свет от камеры — план

> **For agentic workers:** REQUIRED SUB-SKILL: Use executing-plans for native execution. Steps use checkbox (`- [x]`) syntax.

**Goal:** Добавить локальный звёздный фон с Луной, мягкий свет от камеры для 3D-рельефа и переключатель в слоях.

**Architecture:** Фоновый слой `#sky` под прозрачной областью WebGL-канвы с двумя копиями панорамы неба; синхронизация с `bearing` по событиям карты. В `terrain.js` — мягкий viewport-привязанный hillshade только при включённых 3D и небе.

**Tech Stack:** Vanilla JS, MapLibre GL JS 5.15.0, CSS, локальные ассеты, Python/Pillow для подготовки текстур.

**Spec:** `docs/superpowers/specs/2026-12-24-space-background-design.md`

## Global Constraints

- Работает офлайн; новые ассеты только в `MVP/app/data/sky/`.
- Не ломать QA (`Atlas QA Don`), настройки и текущие слои.
- Свет от камеры не должен высветлять поверхность.

## Review Focus

- Прозрачность карты вне глобуса: небо не должно перекрывать океан/сушу и наоборот.
- Панорама неба должна корректно зацикливаться при любом `bearing` и менять положение Луны.
- Выключение «Ночного неба» должно убирать фон и дополнительный свет, сохраняя выбор после перезапуска.
- Офлайн-режим не должен отключать локальное небо.
- QA-сценарий не должен зависеть от удалённых элементов.

---

### Task 1: Ассеты неба и Луны

**Files:**
- Create: `MVP/app/data/sky/stars.jpg`, `MVP/app/data/sky/moon.png`
- Modify: `MVP/LICENSES.md`

- [x] Скачать/подготовить панораму NASA Deep Star Maps (3840×1920, слегка поднять яркость), сгенерировать PNG Луны с прозрачным фоном.
- [x] Указать источник и авторство в `LICENSES.md`.

### Task 2: Фон и переключатель

**Files:**
- Create: `MVP/app/sky.js`
- Modify: `MVP/app/index.html`, `MVP/app/qa.html`, `MVP/app/ui.css`, `MVP/app/library.js`

**Interfaces:**
- `syncSpace()` — читает `preferences.space`, переключает `body.space`, `#sky`, вызывает `updateSky()`.
- `updateSky()` — позиционирует `#skyTrack` от `map.getBearing()`.

- [x] Добавить `#sky`/`#skyTrack`/`.skyMap` и чекбокс `#space` в обе страницы, `<script src="sky.js">` перед `imagery.js`.
- [x] Подключить `syncSpace()` в `applyLayers()`, сохранить в `geo.layers` (`preferences.space` по умолчанию `true`).
- [x] Проверить, что фон виден вокруг глобуса, Луна на месте, вращение сдвигает панораму, выключение возвращает прежний фон.

### Task 3: Свет от камеры и проверки

**Files:**
- Modify: `MVP/app/terrain.js`, `MVP/app/qa.html`, `MVP/PROGRESS.md`, `MVP/README.md`

- [x] Добавить/убирать мягкий hillshade `sunlight` (viewport anchor, полупрозрачные цвета) при `terrainActive && preferences.space !== false`.
- [x] Добавить в QA проверки неба, переключателя и сохранения; обновить документацию.
- [x] Прогнать QA и визуальную проверку в headless Edge/WebView2; обновить `MVP/GeoLoom/app`.
