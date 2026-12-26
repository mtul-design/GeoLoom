# GeoLoom Optimization Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use test-driven-development and executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Implement the five stages of `docs/OPTIMIZATION_GUIDE.md` so tile loading, DEM priorities, contours, RAM reserves and slow-network behavior are measurable and improved without replacing MapLibre.

**Architecture:** Keep the current `app/*.js` modules and protocols. Add lightweight counters exposed through `window.__perfSnapshot()`/`__perfReset()`, byte-bounded LRU reserves, a bounded camera-motion prefetch planner, a priority DEM queue with atomic contour publication, and EWMA-based slow-network throttling.

**Tech Stack:** Vanilla JS in WebView2/Edge, MapLibre GL JS 5.15 (unchanged vendor), Python 3.12 + Playwright + Edge 159 performance/regression tests, .NET 10 desktop wrapper.

**Spec:** `docs/OPTIMIZATION_GUIDE.md`. Target branch: `feature/optimization` in isolated worktree `..\GeoLoom-optimization`; base `fd673f9` = `origin/dev` + guide/anonymized-report commits. `main` and `dev` stay untouched.

## Global Constraints

- No new backend, CDN, JS dependency, network host, or `app/vendor/maplibre-gl.js` edit.
- Strict Sentinel mode never contacts Esri; `both` switches at 100 km; ocean fallback unchanged.
- Every speculative store/queue is bounded by tiles and bytes, cancellable, and disabled when hidden, `saveData`, or 2g.
- Forecast `z/x/y` is clamped to provider bounds and `[0, 2^z)`; tile URLs stay static HTTPS templates.
- Do not change `localStorage` keys/formats; no user coordinates in logs; aggregate logs only.
- Never run graphical Playwright tests concurrently. Save perf results in new `perf/*.json`; do not overwrite baseline files.
- Update `?v=` in both `app/index.html` and `app/qa.html` for every changed app script.
- Commit and push each verified stage to `origin/feature/optimization`; PR to `dev` only with explicit consent.
- Perf traffic budget chosen by user: ≤ +20% bytes in network scenario, prefetch hit-rate ≥ 50%, ≤ 8 speculative tiles per predicted pass.

## Review Focus

- A speculative/forecast controller aborted by movement or direction change must not cancel a visible request sharing the same pending transfer (refcount `users` must stay intact), and must not store a late result after abort.
- Phase switching or rotation during a forecast must not leak timers/listeners or keep prefetching into the previous provider/direction.
- Strict Sentinel mode, hidden window, saveData/2g and slow network must produce zero speculative requests without blocking visible or high-priority tiles.
- DEM joins/upgrades: a high-priority consumer joining a queued low-priority job must promote it, and aborting one consumer must not cancel other users.
- Contour errors/aborts must leave the previous GeoJSON layer visible; a partial tile set must never replace a complete layer.

## File Structure

- `app/logs.js`: shared counter helpers + `window.__perfSnapshot()`/`__perfReset()`.
- `app/imagery.js`: tile queue counters, LRU reserves, camera predictor, predictive `warmNearby`, network EWMA and adaptive limits.
- `app/settings.js`: graphics preset reserve byte budgets.
- `app/terrain.js`: `fetchDemTile(..., priority)` priority queue, DEM counters and low-priority predicted parents.
- `app/contours.js`: atomic publication and cache/worker counters.
- `app/index.html`, `app/qa.html`: bumped `?v=` versions.
- `tools/perf.py`: network scenario with 240 ms mocked latency, frame/queue/cache metrics and `--delay`.
- `tools/test_cache_budget.py`: reserve byte budget, LRU order, copy/hit semantics and hidden guard.
- `tools/test_optimization.py`: forecast bounds/cancellation/hit-rate, DEM priority/refcount, atomic contours, slow-network/saveData adaptation.
- `perf/opt-*.json`: stage baselines and comparisons.
- `docs/PROGRESS.md`, `docs/ARCHITECTURE.md`: measured results, budgets and decisions.

## Task 1: Stage 0 — instrumentation, network harness, baseline

**Files:** `app/logs.js`, `app/imagery.js`, `app/terrain.js`, `app/contours.js`, `app/index.html`, `app/qa.html`, `tools/perf.py`, `tools/test_optimization.py`, `perf/opt-baseline*.json`, `docs/PROGRESS.md`.

**Interfaces:**
- Produces `window.__perfSnapshot()` returning `{frames, queue, cache, prefetch, dem, contours, network}` and `window.__perfReset()` resets deltas while keeping current sizes.
- Produces `scenario_network()` and CLI `--only network`, `--delay <ms>` in `tools/perf.py`; measures from final `moveend` to center tile and full sampled coverage.

- [ ] Add a failing `snapshot_shape` browser check asserting the snapshot groups and queue/frame increments exist.
- [ ] Implement counter helpers in `logs.js` and minimal call-site counters without behavior changes.
- [ ] Add the 240 ms network scenario to `perf.py`; run `python tools/test_optimization.py` and baseline perf.
- [ ] Save `perf/opt-baseline.json` (and network-only if needed), record date/branch/Edge 159.0.4402.78/viewport/preset/delay and numbers in `docs/PROGRESS.md`.
- [ ] Run the profile test set, commit and push.

## Task 2: Stage 1 — byte-bounded LRU reserves

**Files:** `app/imagery.js`, `app/settings.js`, `tools/test_cache_budget.py`, `app/index.html`, `app/qa.html`, `docs/ARCHITECTURE.md`, `docs/PROGRESS.md`.

**Interfaces:**
- Presets add `reserveBytes`/`hdReserveBytes`: low 8/12 MB, medium 16/24 MB, high 24/32 MB; count caps stay 32/40.
- Helpers `reserveGet(kind,key)`, `reservePut(kind,key,buf)`, `reserveClear(kind)` maintain `reserveBytes`/`hdReserveBytes` and eviction counters; `reserveGet` touches LRU, `reservePut` rejects oversized buffers, `readTile` returns copies.

- [ ] Write failing `tools/test_cache_budget.py`: fill beyond byte limit, verify `usedBytes <= limit`, oldest evicted, touched older item survives, oversized rejected, reserve hit makes no network request, source buffer not detached.
- [ ] Implement LRU helpers and update all `reserve`/`hdReserve` write/read/clear sites; block hidden `warmNearby` scheduling.
- [ ] Expose bytes/limits/evictions in snapshot; trim reserves on graphics preset change.
- [ ] Run `test_cache_budget.py`, profile tests, network/steady perf; record results.
- [ ] Commit and push.

## Task 3: Stage 2 — predictive camera prefetch

**Files:** `app/imagery.js`, `tools/test_optimization.py`, `app/index.html`, `app/qa.html`, `docs/PROGRESS.md`, `perf/opt-step2*.json`.

**Interfaces:**
- `cameraMotion` EMA state (`center` Mercator, `vx/vy`, zoom velocity, bearing, timestamps), `predictTarget()` returns clamped Mercator target or null.
- `warmNearby(predicted=false)` or shared planner uses limit 8 for predicted pass, priority target/leading edge → parents → neighbors, only `desiredSatellite()`; `isSpeculationAllowed()` checks hidden/saveData/2g/slow.
- `prefetch.stored/consumed/aborted/forecastStored/forecastConsumed` counters and adaptive limit/horizon when hit-rate < 0.5.

- [ ] Write failing `predictive_prefetch_flow`: bounded ≤ 8 speculative requests, target ahead in movement direction, abort on reversal/zoom/rotation, strict Sentinel makes zero Esri calls, hidden/saveData makes zero speculative requests.
- [ ] Implement tracker, planner, cancellation and hit-rate accounting; keep `users` refcount intact.
- [ ] Run network perf (3 runs), verify center/full coverage target, hit-rate ≥ 50%, ≤ +20% bytes; if not met, tune within constraints or record actual result/ruling before committing.
- [ ] Run profile tests, commit and push.

## Task 4: Stage 3 — DEM priorities + atomic contours

**Files:** `app/terrain.js`, `app/contours.js`, `app/imagery.js`, `tools/test_optimization.py`, `tools/test_regressions.py`, `app/index.html`, `app/qa.html`, `docs/ARCHITECTURE.md`, `docs/PROGRESS.md`, `perf/opt-step3*.json`.

**Interfaces:**
- `fetchDemTile(z,x,y,signal,priority='auto')` with priorities `high|auto|low`, max 4 active, low waits while high/auto queued, max-priority promotion when joining pending job, refcounted cancellation unchanged.
- `updateContours()` publishes only when all plan tiles fulfilled and not aborted; on failure/abort keeps previous source data and fires `contoursupdated` with `applied:false`.
- Cursor uses `high`, terrain/water/contours `auto`, predicted parents `low` (1–2 tiles when active).

- [ ] Write failing DEM priority/promotion/shared-cancel flow and atomic-contour failure flow.
- [ ] Implement priority queue, counters, predicted low DEM parents, and atomic contours; leave DEM/contour cache byte budgets unchanged unless memory/steady data justifies.
- [ ] Run `steady` + network perf, profile suite and QA; record terrain/contour numbers.
- [ ] Commit and push.

## Task 5: Stage 4 — slow-network/resource adaptation

**Files:** `app/imagery.js`, `app/terrain.js` (if needed), `tools/test_optimization.py`, `tools/perf.py`, `app/index.html`, `app/qa.html`, `docs/PROGRESS.md`, `perf/opt-step4*.json`.

**Interfaces:**
- EWMA raster/DEM latency, hysteresis slow flag (on threshold > ~120 ms after ≥6 samples, off < ~70 ms), snapshot `network.{rasterMs,demMs,slow,samples}`.
- Slow: auto queue limit 12 vs fast 24, no low speculative requests; frame pressure pauses low requests; `saveData`/2g visible-only.
- `--delay 0` network perf scenario for fast comparison.

- [ ] Write failing slow/fast adaptation flow: 240 ms reaches slow state and reduces speculative requests/concurrency; 0 ms stays fast; `saveData`/2g zero speculative; high-priority remains.
- [ ] Implement EWMA/hysteresis, adaptive limits and resource guards; wire DEM latency samples.
- [ ] Run network perf at `--delay 240` and `--delay 0`, profile suite, QA; verify fast scenario remains fast.
- [ ] Commit and push.

## Task 6: Final verification and documentation

**Files:** `docs/PROGRESS.md`, `docs/ARCHITECTURE.md`, `docs/README.md` if needed, version tags in both HTMLs; final perf files.

- [ ] Run full `python tools/perf.py --label opt-final --runs 3 --out perf/opt-final.json`, all six profile tests, new optimization tests, sequential.
- [ ] Build/publish desktop app if possible and run `GeoLoom\GeoLoom.exe --qa`; sync `GeoLoom/app` via publish (ignored build output).
- [ ] Update docs with final results, criteria status, limitations (headless vs real WebView2, no pixel diff, residual risks), version tags.
- [ ] Check `git diff`, `git status`, no secrets/vendor edits, commit and push; dispatch/perform final review and report commit hashes, criteria, rulings and deferred minors.
