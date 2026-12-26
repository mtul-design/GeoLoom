# 04. Подсистемы оптимизации: RTTI, ключи, конфиги

Источник имён — RTTI-строки `.?AV...@earth@@` и строковые литералы `googleearth_pro.dll`; полные списки классов — в [rtti-classes.txt](rtti-classes.txt). Отсутствие дизассемблирования означает, что здесь подтверждено **наличие** механизма, но не его точные числовые пороги.

## 1. LOD / квадродерево / тайлы

Классы (`earth::evll`, `earth::geobase`, `keyhole`):
`MapTilePyramid`, `MapTilePyramidSchema`, `QuadTree`, `QuadNode`, `QuadTreePath`, `QuadTreeOptions`, `CachedQuadTree`, `LocalQuadTree`, `LocalQuadTreeIntersector`, `LocalQuadNode`, `QuadNodeHandler`, `QuadNodeVisitorReadWriteInterface`, `CollectDrawableQnHandler`, `GetMaxQuadTreeLevelForDrawableVisitor`, `DirtyAllQuadNodes`, `GroundQuadAdjuster`, `QuadOrigin`, `QuadTreePacket16`, `QuadtreePacket`, `QuadtreePacket_SparseQuadtreeNode`, `QuadtreeNode`, `QuadtreeLayer`, `QuadtreeImageryDatedTile`, `QuadtreeImageryDates`, `QuadtreeImageryTimedTile`, `CachedQuadTree`, `QuadTreeDioramaFetcherImpl`, `ImageTile`, `TileInfo`, `TileTex`, `TexWorkTimer`, `StreamTex`, `StreamTile`, `StreamMipLevel`, `StreamManager`, `StreamGroup`, `StreamDisplay`, `StreamLabel`.

Ключи/строки: `tilePrefetchAhead`, `tilePrefetchBehind`, `MetaDataPrefetchDepth`, `calcDioramaMinLod`, `channelLODs`, `<etChannelLOD>`, `maxQuadNode`, `maxDrawable`, `maxDrawableCount`, `maxRelativeTextureLevel`, `LOD_PARENT_HERE`, `LodCulled`.

## 2. Предзагрузка и сеть

Классы: `PredictiveViewPrefetcher`, `PrefetchView`, `PrefetchViewHandle` (через `SyncNotify<VPrefetchObserver…>`), `PrefetchObserver`, `PrefetchedIcon`, `DeadReckoningCameraPredictor` (`earth`), `BandwidthAdjuster`, `NetLoader`, `CompleteRequestQueue`, `NetRequestArray`, `PendingRequestForwarder`, `HttpRequestPriorityQueue` (`earth::net`), `HttpRequest`, `HttpConnection`, `HttpConnectionFactory`, `ConnectionCache`, `ConnectionManager`, `ConnectionRequestPair`, `ConnectionRefCounter`, `QtHttpConnection`, `QtHttpConnectionFactory`, `QtHttpNetworkAccessManager`, `QtHttpRequest`, `QNetworkCookieJarExt`, `AsyncFetchJob`, `RequestDoneJob`, `InvokeCallbackJob`, `FinishKmzJob`, `UnzipJob`, `KmzCacheEntry`, `OauthHttpSigner`, `Oauth2HttpSigner`, `RequestCallbacks`, `SyncRequestCallback`.

Ключи/строки: `predictivePrefetchEnable`, `predictivePrefetchTimeSecs`, `predictivePrefetchVisualize`, `high priority prefetch LOD`, `low priority prefetch LOD`, `maxHttpThreads`, `maxRequestsPerQuery`, `maxRequestsBacklog`, `maxRequestsCompaction`, `force_max_requests_per_query`, `max_requests_per_query`, `HttpThreadPool`, `failed fetch, retry in %f`, `autoOfflineFromTooMany404`, `cubeFaceTimeoutMs`, `fetch`/`retry` обработчики (`RetryTimer`, `FetchErrorHandler`).

## 3. Планировщик и потоки

Классы: `EnhancedScheduler`, `SchedulerOptions`, `JobPool`, `JobInfo`, `IJobAddedObserver`, `WorkerThreadRunner`, `DiskWriteThreadRunner`, `PseudoMainThreadRunner`, `AbstractWorkerThreadRunner`, `NotifyingScheduler`, `ImmediateJobScheduler`, `IJobScheduler`, `ProxyJob`, `AbstractJob`, `AsyncJob`, `AsyncThreadHandler`, `AsyncWriterJob`, `TimedJob`, `TimedJobManager`, `IntervalJobHandle`, `RepeatedJobTimer`, `WorkerThread`, `MainThreadJobExecutor`, `Tr1FunctionJob`, `UnrefJob`, `WorkIteratorJob`, `DiskWriteJob`, `ReadJob`, `EntryReadJob`, `GigaTileWriteJob`, `BuildInstanceSetJob`, `GlyphAtomDestroyerJob`, `AsyncTessellationJob`, `DecodeFilter`, `ImageEncodingPool`, `VideoEncodingThread`, `EncodingWorker`, `CellManagerPool`, `MemoryManager`, `MemoryPool`, `AlchemyHeap`, `igMallocMemoryPool`, `igMemoryPool`.

Строки: `EnhancedScheduler-%1`, `Job Scheduler`, `Scheduler`, `frameSchedulerTime`, `scheduleRepaint()`, `Scheduler tracing is disabled.`, `DiskWriteThreadRunner`, `PseudoMainThreadRunner`.

## 4. Кэш

Классы: `Cache`, `CacheNode`, `CacheKey`, `CacheHandle`, `CacheContext`, `CacheContextImpl`, `CacheLoader`, `CacheCallback`, `CacheMainReferent`, `CacheReferent`, `CacheCompactionSettingGroup`, `MemoryCacheOptions`, `DiskCacheOptions`, `DrawableDataCache`, `DrawableCacheNodeType`, `ImageCacheEntry` (`earth::geobase`), `FileResourceCache`, `MemMapCache`, `FileResourceLoader`, `GEWrapIDiskCache`, `IGEDiskCache`, `IDiskCache`, `LdbDiskCache`, `LdbCacheStats`, `LdbLogger`, `LruCleaner`, `ReclaimJob`, `ReclaimStrategy`, `IReclaimStrategy`, `ManagerJob`, `DiskWriteThreadRunner`, `CacheLatencyObserver`, `CachedProviderStat`, `ProviderStat`, `enableTextureCRCCache`.

LevelDB-классы: `leveldb::Cache`, `leveldb::ShardedLRUCache`, `leveldb::TwoLevelIterator`, `leveldb::Version`. `LdbDiskCache`/`LdbCacheStats`/`LdbLogger` — обвязка Earth поверх LevelDB.

Строки и ограничения UI:
- «Maximum memory cache size is dependent on the amount of physical memory installed on this system. Disk cache size may be up to 2048MB. Changes will take effect next time the application is started.»
- «Based on the amount of memory installed on your system (%1 MB), the memory cache must be limited to %2 megabytes.»
- «Memory cache cannot exceed 5 times the disk cache size (%1 megabytes)»
- «Disk cache cannot exceed %1 megabytes», «Disk cache must be at least %1 megabytes»
- «Memory cache size must be at least %1 megabytes»
- «Clear disk cache», «Clear memory cache», «%.1lf MB cache size», «Current Cache size %d.»
- «Could not convert JPEG image in disk cache to compressed format.»
- «The disk cache blocks per allocation can not be changed after the cache has been created.»
- «[COLLADA disk cache] …», «[Texture disk cache] …»
- «Found deprecated compressed buffer. Please clear your disk cache.»

Ключи: `maxReleasableMemCacheEntries`, `maxTextureMemorySizeInMb`, `textureCompressionMinSize`, `textureWorkQueueSize`, `disk cache size`, `memory cache size`, `cacheSizeOnDiskInMB`, `totalDiskCacheSizeMb`.

## 5. Рельеф, 3D-снимки, здания, растительность

- Рельеф: `TerrainManager`, `ITerrainManager`, `ITerrainRenderer`, `TerrainMesh`, `TerrainOptions`, `TerrainGeometryAttr`, `TerrainSideDatabaseOptions`, `TerrainCacheNodeType`, `TerrainSceneGraphManager`, `TerrainSunSceneGraphManager`, `TerrainOverlayManager`, `TerrainElevationChangeHandler`, `FetchQnTerrainHandler`, `GETerrainFanManager`, `TerrainFanManager`, `FanInfo`, `GeomInfo`, `TerrainPacketExtraDataProto`, тесселяторы `DefaultSurfaceTessellator`, `FanSurfaceTessellator`, `SphericalSurfaceTessellator`, `UniformSurfaceTessellator`, `ISurfaceTessellator`, `AsyncTessellationJob`, `WaterSurfaceManagerInterface/Impl`, `WaterSceneGraphManager`, `WaterGeometryAttr`, `WaterSurfaceTileProto*`, `StrataMesh`.
- RockTree (3D-изображение): `RockTree`, `RockTreeExplorer`, `RockTreeObserver`, `RockTreeOptions`, `IRockTreeExplorer`, `RockNode`, `RockNodeFactory`, `IRockNodeFactory`, `RockTreePath`, `RockMetadataEntry`, `RockMetadataInfo`, `RockDataEntry`, `RockDataProxyBase`, `RockNodeUrlBuilder`, `RockNodeSet`, `BasicRockMetadata`, `RockStagingSettingObserver`; proto `geo_globetrotter_proto_rocktree` (`NodeKey`, `NodeDataRequest`, `BulkMetadataRequest`, `ViewportMetadataRequest`, `Mesh`, `Texture`, `TextureData`, `NodeData`, `NodeMetadata`, `TileKeyBounds`, `Copyright`, `CopyrightRequest`, `DatedNode`, `KmlCoordinate`, `PlanetoidMetadata`, `QualityMeasurements`).
- GigaTile / Replica / потоковые модели: `GigaTile`, `GigaTex`, `GigaMipLevel`, `GigaTileCacheAdapter`, `GigaTileCacheEntry`, `GigaTileDeserializer`, `GigaTileUrlBuilder`, `GigaTileWriteJob`, `ImageTilePriorityQueue<GigaTile>`, `ReplicaManager`, `ReplicaTile`, `ReplicaData`, `ReplicaDecoder`, `ReplicaBuilder`, `ReplicaGenericBuilder`, `ReplicaGenericInstanceSet`, `ReplicaInstanceSet`, `ReplicaLayerMap`, `StreamedModelDecoder`, `StreamedModelManager`, `StreamedModelLayerMap`, `keyhole::replica::*`.
- Diorama (legacy 3D-здания): `DioramaManager`, `DioramaPacket`, `DioramaData`, `DioramaGeometryData`, `DioramaTextureData`, `DioramaQuadSet`, `DioramaBudgeter`, `DioramaOptions`, `DioramaObserver`, `DioramaLayerMap`, `IDioramaFetcher`, `QuadTreeDioramaFetcherImpl`, `DioramaPacketCacheNodeType`, `DioramaQuadSetCacheNodeType`, `DioramaBlacklist`. Строки: `DioramaBudgeter report at frame `, `Diorama scene graph for manager %p at frame %d:`, `calcDioramaMinLod`, `Use 3D Imagery (disable to use legacy 3D buildings)`, `Use 3D Imagery`, `3D Buildings`.
- SpeedTree: `SpeedTreeManager`, `SpeedTreeLoader`, `SpeedTreeGroup`, `SpeedTreeInstance`, `STLod`, `Frond STLoD`, `Branch STLoD`, шейдеры `st*`.
- Земля/глобус: `Globe`, `GlobeSchema`, `MapTilePyramid`, `CubeMesh`, `CubeMeshEntry`, `SphereGeometry`, `PlanetOptions`, `AtmosphereEffect`, `AtmosphereSunEffect`, `CloudObjectObserver`.

## 6. Отсечение и выборка

Классы: `SurfaceCuller`, `PolarSurfaceCuller` (`earth::math`), `CullRect`, `CullRegion`, `PolarCull`, `FrustumSurfaceMotion`, `ICullingBoxRestrictor`, `ClippingPlanesCalculator`, `FilterByViewport`, `FilterFunc`, `LocalQuadTreeIntersector`, `DrawableVisitorInterface`, `DrawableVisitorDefault`, `CollectDrawableQnHandler`, `CreateDrawableGeometryVisitor`, `GetMaxQuadTreeLevelForDrawableVisitor`, `DrawableFIFOQueue`, `DrawableNearCameraQueue`, `PriorityQueue<Drawable*, DrawableFIFOPredicate>`, `PriorityQueue<Drawable*, DrawableNearCameraPredicate>`, `DrawablesManager`, `IDrawableWorkQueue`, `DrawableWorkQElement`.

## 7. Графика, текстуры, шейдеры

- Alchemy/Gap: `igVisualContext`, `igTextureAttr`, `igTextureBindAttr`, `igTextureMatrixAttr`, `igTextureStateAttr`, `igAttrContext`, `igOglVertexArray1_1`, `igCachedTexture`, `igVBOBlock`, `igGfxShaderConstant`, `igImage::isCompressed`, `setTextureMaxAnisotropy`, `igBoundingBoxesMaker`.
- Ключи: `Render/hardwareTextureCompression`, `Render/enableGLSLShaders`, `Render/vsync`, `Render/Antialiasing`, `Render/useSimplifiedWaterShader`, `enableAnisotropicLod`, `enableMipMaps`, `enableMipmaps`, `generateFullMipmapPyramid`, `anisotropy`, `anisotropyEnable`, `antialias`, `antialiasMode`, `disableAnisotropicFiltering`, `texture compression`, `mipMapEnable`, `mipmap_bias`, `maxTextureSize`, `maxTextureMemorySizeInMb`, `textureCompressionMinSize`, `textureWorkQueueSize`, `maxRelativeTextureLevel`, `enableTextureCRCCache`, `maxReleasableMemCacheEntries`, `LOD Fade…`.

## 8. Профилирование и служебные флаги

Классы/строки: `FrameProfiler`, `StutterRecorder`, `SceneResolutionRecorder`, `AbstractPerfMetric`, `TimeMetric`, `CountMetric`, `AverageValueMetric`, `MaxValueMetric`, `JobStatsAggregator`, `JobHistogramStats`, `CsiLogServer`, `MemoryBarGraph`, `MemoryDialog`, `TerrainLogViewer`, `StreamDisplay`, `IStreamingProgress`, `NativeGetStreamingPercentMsg`; флаги `--enableRuntimeProfiling`, `--auto_switch_to_ogl`, `--novsync`/`-novsync`, `--auto_switch_to_ogl`, `--disableNetwork`.

## 9. Полный текст `drivers.ini` (3803 Б)

```ini
;;; Default blend efficiencies.
;;; Heavily favor GPU skinning for unknown hardware.
SETTINGS {
    CPUVertexBlendEfficiency = 1.2
    GPUVertexShaderPerfRating = 4.0
    GPUTLPerfRating = 1.0

    ; This tells Alchemy to release its references to images
    ; once they are loaded into texture memory.  The only draw-back
    ; to doing this is that igVisualContext::getTextureSource() no longer
    ; works.
    discardOriginalTextureImages = true

    ; Enable texture pooling in the visual context.  Configure the pool to hold
    ; at most 128 textures and accept textures no smaller than 32x32 and no
    ; larger than 256x256.
    enableTexturePooling = true
    texturePoolCapacity = 128
    texturePoolMinDimension = 32
    texturePoolMaxDimension = 256

    ; Enable hardware compression for images.
    Render/hardwareTextureCompression = true
    ; Use un-simplified water shader for desktop
    Render/useSimplifiedWaterShader=false

    useSoftwareVertexBlendingForCustomShaders = false

    ; This controls the building parameters if performance quality
    ; is enabled. It is disabled by default.
    PerformanceQuality/minNumBuildings = 50
    PerformanceQuality/minBuildingPerfScore = 0.5
    PerformanceQuality/maxNumBuildings = 150
    PerformanceQuality/maxBuildingPerfScore = 2.0
    PerformanceQuality/buildingScalingPower  = 1

    Maps/docsAutoUploadEnabled = true

    ; Use GLSL shaders and fixed-function in Alchemy emulation.
    ; Platforms that don't support GLSL will fall back to ARB shaders
    ; and/or normal OGL fixed-function.
    emulateFixedFunctionWithGL2Shaders = true
    Render/enableGLSLShaders = true

    enableMipmaps = true

    ; Turn on VBO support for OGL.
    enableVertexBufferObjects = true
    ; Only use VBOs for some of the vertex arrays.
    geometryUsesVBOByDefault = false
}

OS = linux {
    SETTINGS {
        onlyOGL = true
        Render/pointAndLineSmoothEnable = true
    }
    PLATFORM_VERSION >= 1. {
        SETTINGS {
            cantRun = true
        }
    }
}

OS = macos {
    SETTINGS {
        onlyOGL = true
    }
}

OS = win_nt {
    PLATFORM = ogl {
        PLATFORM_VERSION >= 1. {
            SETTINGS {
                forceDX = true
            }
        }
        GFX_CAPABILITY(IG_GFX_CAPABILITY_GL2_SHADERS_SUPPORTED) = 0 {
          SETTINGS {
            cantRun = true
            recommendDX = true
          }
        }
    }
    PLATFORM = ogles20 {
        GFX_CAPABILITY(IG_GFX_CAPABILITY_GL2_SHADERS_SUPPORTED) = 0 {
            SETTINGS {
                cantRun = true
                recommendOGL = true
            }
        }
    }
}
```

(Комментарии в исходном файле сокращены при перепечатке только в блоке `OS = linux/macos`; ключевые настройки приведены дословно.)

## 10. Полный текст `PCOptimizations.ini` (661 Б)

```ini
;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;
;
; Optimizer configuration generated by sgFinalizer
;
;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;

; Global settings

[OPTIMIZE]

optimizationCount = 2

hierarchyCheck = true

;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;
;
; igRemoveNames
;
;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;

[OPTIMIZATION1]

name = igRemoveNames

;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;
;
; igCreateBoundingBoxes
;
;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;

[OPTIMIZATION2]

name = igCreateBoundingBoxes

optimize = true

removeOldVolumes = true

createNewVolumes = true
```

## 11. Шейдеры (`client/shaders/`)

- `atmosphere.glslesf`, `atmosphere.glslesv`, `atmosphere.glsllib`, `lighting.h`, `color.h`, `glsles.h`;
- `stars.glslesf`, `stars.glslesv`;
- `watersurface.glslesf`, `watersurface.glslesv`, `water.glsllib`;
- `hammer_aitoff.glslesf`, `hammer_aitoff.glslesv`;
- `precipitation_double_cone.glslesf`, `precipitation_double_cone.glslesv`;
- `viewshed.h`;
- SpeedTree: `stbillboard`, `stbranch`, `stfrond`, `stleafcard`, `stleafmesh` (файлы `.arbfp1/.arbvp1`, `.asd`, `.cfg`, `.glslesf/.glslesv`, `.ps_2_0/.vs_2_0`), `speedtree_configuration_glsles.h`, `speedtree_utils_glsles.h`, `stcommonobjects.ini`.

## 12. Числа из локального кэша

- `unified_cache_leveldb_leveldb2`: 667 `.sst`, 1351,2 МБ; `003204.log` 2 561 852 Б; активный WAL — 235 put-записей (156 URL `kh.google.com`, 79 служебных); payload-блоки 32 792 Б (77 шт.) + 16 306 Б (1 шт.), метаданные 24 Б (78 шт.), `cachestatus` 16 Б (79 шт.).
- Вхождения URL во всех файлах кэша: `kh.google.com` 82 358, `khmdb.google.com` 3 856, `mw1.google.com` 8 (`Stars/stars.pb`).
- `ldbcache_log.txt` — примеры compaction: «Compacting 1@0 + 5@1 files => 9941070 bytes», «Generated table #3095: 343 keys, 18000 bytes», «Moved #3095 to level-2 18000 bytes OK».
