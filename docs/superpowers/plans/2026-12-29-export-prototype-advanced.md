# Export Prototype Advanced Features (Stage 1) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use executing-plans to implement this plan task-by-task. Steps use checkbox (`- [x]`) syntax for tracking.

**Goal:** Add real LOD tile loading, six map projections, configurable coordinate frame/grids, scale types and real orientation data to the standalone export prototype, and remove rotation/opacity from object settings.

**Architecture:** Pure JS modules (`projections.js`, `tiles.js`) plus integration in `prototypes/export-redesign/app.js`, `index.html`, `style.css`. The existing 2D canvas renderer builds a source mosaic and inverse-projects map pixels into the stationary frame; grids/labels use forward projection.

**Tech Stack:** Browser JavaScript/Canvas 2D, WGS84 formulas, WMM2025 constants already in `app.js`, Node for unit tests, Playwright for UI checks.

**Spec:** `docs/superpowers/specs/2026-12-29-export-prototype-advanced-design.md`

## Global Constraints

- Standalone prototype only; do not change `app/`.
- No new runtime dependencies.
- Tile hosts allowlisted HTTPS only; clamp tile coordinates and request counts.
- Preserve all existing prototype behavior/tests (margins, knife, magnetic grid, object inspector, watermark, etc.).
- Object inspector must not contain rotation or opacity controls.

## Review Focus

- Invalid/non-finite projection inputs and polar/extreme latitudes must not produce NaN or freeze rendering.
- Tile providers may fail, time out, return 404, or violate CORS; fallback must be visible and non-blocking.
- Grid/frame labels must stay on the sheet and never clip outside paper after offsets.
- Multiple scales/transverse scale must not overlap or clip their legend box.
- Projection changes must update grid, coordinates, north convergence and scale denominator together.

---

### Task 0: Remove rotation/opacity from object settings

**Files:** `prototypes/export-redesign/index.html`, `app.js`, `style.css`

- [x] Remove `objOpacity`, `objRotate` fields and their wrappers from `index.html`.
- [x] Remove refs/listeners in `app.js`, keep `opacity`/`rotate` state neutral (or stop applying them in `withObjTransform`); remove `.obj-duo` CSS and adjust tests that assert these controls. Rotation hit-test code can stay harmless or be simplified without breaking drag/resize.
- [x] Run `node --check` and existing Playwright suite after updating assertions; verify no `#objOpacity`/`#objRotate` elements.

### Task 1: Projection module + reference tests

**Files:** create `prototypes/export-redesign/projections.js`, `tests/export-projections.test.cjs`.

**Interfaces:** `window.GeoLoomProj` (also `module.exports` in Node): `projections` metadata, `forward(id, lon, lat, params) -> {x,y}` in metres, `inverse(id, x, y, params) -> {lon,lat}`, `formatCoord(value, format, axis)`, `pointScale(id, lon, lat, params)`, `convergence(id, lon, lat, params)`.

- [x] Write failing Node tests: round-trip <1e-6° for all six projections; Mercator known point; UTM zone 33N central meridian easting 500000 and Italy point; LCC/Albers reference comparisons (EPSG guidance / independently computed values); Gauss–Kruger zone; Equirectangular; format DD/DMS/DDM; scale factor and convergence finite at demo region.
- [x] Implement ellipsoidal WGS84 Mercator, LCC 2SP, Albers, Transverse Mercator (UTM/GK), polar stereographic and geographic equidistant; clamp latitude/extent; validate/normalize params.
- [x] Run test file with bundled Node; all pass; `node --check projections.js`.

### Task 2: Tile loader/math module + tests

**Files:** create `prototypes/export-redesign/tiles.js`, `tests/export-tiles.test.cjs`.

**Interfaces:** `window.GeoLoomTiles` / `module.exports`: `providers`, `lonLatToTile(lon,lat,z)`, `tileBounds(z,x,y)`, `tileRangeForBounds(bounds,z,maxTiles)`, `urlFor(provider,z,x,y)`, queue/cache/manager API `createManager({fetchImpl, ImageCtor, limits})` with `loadTiles(provider, tiles) -> Promise`, `get(key)`, `clear()`, `stats()`.

- [x] Write tests for Web Mercator tile x/y math, bounds/range clamping, max tile cap, URL generation, cache eviction/in-flight dedupe, failed tile counting with fake image loader.
- [x] Implement allowlisted providers (OSM, OpenTopoMap, Esri World Imagery, EOX Sentinel-2 if reachable; keep URLs configurable in one table), concurrency cap, timeout, LRU cache (240 tiles), visible tile cap 120, callbacks for progress.
- [x] Run tests and syntax check.

### Task 3: Reprojecion pipeline + LOD UI

**Files:** `app.js`, `index.html`, `style.css`.

- [x] Add state `projection`, `tiles`, `lod`; add new «Карта» tab with projection controls and LOD slider/status + layer source indicator.
- [x] Build source mosaic from loaded tiles (Web Mercator z/x/y) or local demo preview fallback; cache mosaics by key.
- [x] Rewrite map raster rendering: sample output frame grid via inverse projection, bilinear/nearest sample mosaic; low-res during interaction, full-res idle; draw local fallback/badge while loading or offline.
- [x] On projection/tile/frame changes schedule reproject/reload; cap requested tiles and show `z / loaded / needed / offline` status. Probe public tile hosts with small requests; if blocked, fallback gracefully and show provider error.
- [x] Update coordinate mapping callers (geo labels, magnetic grid, attribution, scale denominator) to use projection-aware page↔geo functions instead of linear DEMO_GEO mapping.
- [x] Playwright check: LOD slider triggers real tile requests for a real provider (or shows clear offline fallback if network blocked), projection switch visibly changes map; no console errors.

### Task 4: Coordinate frame

**Files:** `app.js`, `index.html`, `style.css`.

- [x] Add frame state/controls in collapsible section: line count 1–3, minute black-white frame, corner coordinates, intermediate ticks, label sides (top/left vs all 4), nomenclature + neighbour labels, line thickness/color, width, inset/gap.
- [x] Draw frame lines/ticks/minute bands/corner + side labels using projection-aware geo coordinates; keep frames clipped to sheet and labels readable; preserve existing style-specific decorative frames as base or override cleanly.
- [x] Screenshot/manual check with military + atlas styles; Playwright state/geometry check.

### Task 5: Coordinate grid + formats

**Files:** `app.js`, `projections.js`, `index.html`, `style.css`.

- [x] Add grid controls: mode (geographic, UTM, Gauss–Kruger, rectangular km), step, lines solid/dashed/cross, format DD/DMS/DDM, label rotation (-90..90), label placement/edge.
- [x] Implement graticule/projected grid line generation clipped to frame: sample lines in geo/projected coordinates, forward-project; draw dashes/cross ticks; place labels per format/rotation/placement; integrate existing coord font/family/weight/offset settings.
- [x] Ensure labels stay on sheet; reuse WMM grid updates; tests for format strings and grid uniqueness/step; Playwright screenshots for each mode.

### Task 6: Scale block

**Files:** `app.js`, `projections.js`, `index.html`, `style.css`.

- [x] Extend scale object/config: numeric, named, linear, transverse, multi-unit checkboxes (m/km/ft/mi/nmi); compute denominator & named text from projected center scale/frame; allow manual override.
- [x] Redraw scale box with dynamic height for multiple bars/transverse diagonal; update object base sizing/plan.
- [x] Tests: scale denominator sanity (25k-sized range), unit conversion, box grows with multiple scales, no overlap in screenshot.

### Task 7: Orientation block

**Files:** `app.js`, `index.html`, `style.css`.

- [x] Extend north config: arrow / rose / three-direction diagram; true/magnetic/grid switches; display computed declination (WMM2025 existing) and convergence (projection); adapt north box size, magnetic needle uses true→magnetic angle; grid north line uses convergence.
- [x] Add object inspector controls and readout; keep magnetic grid chip working.
- [x] Tests: computed convergence/declination change with projection/center; diagram/arrow variants render; screenshot.

### Task 8: Regression, docs, commits

- [x] Update Playwright suite for removed rotation/opacity + new controls; run full suite, syntax checks, unit tests.
- [x] Update `prototypes/README.md`, `docs/PROGRESS.md`; inspect screenshots.
- [x] Commit logical chunks and push `feature/export-redesign-prototype`; report hashes and any unverified items.
