# Export prototype — advanced map features (Stage 1 design)

## Intent

Turn the standalone export prototype in `prototypes/export-redesign/` from a composition mock into a credible cartographic workspace: real tile detail (LOD), real projection math, coordinate frame/grids, scales and orientation. Stage 2 will add relief/profile, conventional signs, full marginalia and sheet layout extras.

## Decisions agreed with the user

- Work stays in the standalone prototype; `app/` is not changed in Stage 1.
- Hybrid data: real public raster tiles for tile-capable layers with local-preview fallback; real WMM2025 and real projection math; DEM/route/profile real on the demo region in Stage 2; point symbols (forest/rivers/roads/settlements) are a realistic demo dataset.
- Projection set: Web Mercator, Equirectangular, Lambert Conformal Conic, Albers Equal Area, Stereographic (polar), UTM / Gauss–Kruger. Projection changes map geometry and grids, not just labels.
- Work is staged. Stage 1 covers LOD, projections, coordinate frame/grid, scale, orientation. Stage 2 covers relief, route profile, conventional signs, marginalia, extra layout.
- Remove rotation and opacity controls from the object inspector (user follow-up); objects remain movable/resizable.

## Approach

Use pure browser JavaScript modules on top of the existing 2D canvas prototype:

- `projections.js` — UMD module with ellipsoidal WGS84 projections, inverse transforms, coordinate formatters, graticule helpers, grid convergence and point scale factor.
- `tiles.js` — allowlisted raster tile providers, bounded queue/cache, tile math and mosaic builder.
- `app.js` renders page composition as before. For the map frame it builds/reuses a tile mosaic (or local preview) and inverse-projects sampled output pixels into that source; overlays (grids, labels, magnetic grid) are drawn with forward projection. CPU warp is cached and throttled during drag; full quality on idle.
- Existing objects and controls are preserved. New state is grouped under `state.projection`, `state.tiles`, `state.frame`, `state.grid`, `state.scaleCfg`, `state.orientation`.

Alternatives rejected: embedding MapLibre links the prototype to the product and still lacks arbitrary projections; a WebGL warp shader is faster but harder to test and can be added later behind the same projection API.

## Stage 1 requirements

1. **LOD / tiles** — slider chooses tile zoom (8–17). Real layers (satellite/OpenTopo/OSM) load allowlisted HTTPS tiles for the visible frame, display loaded/needed counts and errors, cap concurrency and total tiles, cache in memory, abort stale work. Local-only layers show a clear fixed-raster note. Offline failure falls back to the existing local preview with a visible badge.
2. **Projections** — six projections with parameters: central meridian, standard parallels 1/2, latitude of origin, UTM/GK zone. Auto zone by center longitude, manual override. WGS84 ellipsoidal formulas for Mercator, LCC, Albers, UTM/GK, Stereographic; Equirectangular direct geographic mapping. Unit tests against reference values and round-trips.
3. **Coordinate frame** — 1/2/3 lines, military black-white minute frame, corner coordinates, intermediate ticks, labels on all four sides, sheet nomenclature and neighbouring sheet designations, line width/color/inset/gap. Keep frame stationary.
4. **Coordinate grid** — geographic degree grid, rectangular km grid, UTM and Gauss–Kruger grid modes; configurable step; solid/dashed/cross ticks; label formats DD/DMS/DDM; label rotation and placement; labels follow the cursor-friendly font/offset controls from before.
5. **Scale** — numeric `1:N`, named (`в 1 см ...`), linear bar, transverse (diagonal) scale, multiple simultaneous unit bars, units m/km/ft/mi/nmi. Denominator computed from projected map geometry and paper size, with an editable override check.
6. **Orientation** — compass arrow/rose, true/magnetic/grid north, WMM2025 declination, meridian convergence from the projection, diagram of the three north directions. Existing north object remains movable/resizable.

## Safety and failure handling

- Only allowlisted tile hosts; no arbitrary URL fields. Coordinates are integers clamped to valid ranges. Visible tile count capped; requests have timeouts and failure status; no secrets or user data sent. Attribution stays visible. External text is never inserted with `innerHTML`.
- CPU warp has an output pixel cap and reuses cached mosaics; if a projection produces non-finite values, the renderer falls back to geographic bounds without breaking composition.
- Git rollback point before Stage 1: commit `3c1211d`.

## Non-goals (Stage 2)

DEM contours/hillshade/relief scale, route elevation profile, full topographic symbol library and real OSM attributes, expanded marginalia, inset/overview maps, auto-layout templates.
