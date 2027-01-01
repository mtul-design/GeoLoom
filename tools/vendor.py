import urllib.request,tarfile,io,json,hashlib,base64,pathlib
d=json.load(urllib.request.urlopen('https://registry.npmjs.org/maplibre-gl/5.15.0'))
raw=urllib.request.urlopen(d['dist']['tarball']).read()
assert 'sha512-'+base64.b64encode(hashlib.sha512(raw).digest()).decode()==d['dist']['integrity']
t=tarfile.open(fileobj=io.BytesIO(raw))
out=pathlib.Path(__file__).resolve().parents[1]/'app'/'vendor';out.mkdir(parents=True,exist_ok=True)
for f in ['dist/maplibre-gl.js','dist/maplibre-gl.css','LICENSE.txt']:
 (out/pathlib.Path(f).name).write_bytes(t.extractfile('package/'+f).read())
print(d['version'],d['license'])

# GeoLoom keeps the globe beyond the upstream z12 cutoff. Preserve double
# precision for frustum culling and move the globe camera above the DEM.
def patch_globe(path):
 data=path.read_bytes()
 for old,new in [
  # Bound terrain render targets even with 512px DEM providers.
  (b'this.qualityFactor=2,this.meshSize=128',b'this.qualityFactor=(t._source.geoLoomRttSize||512)/this.tileManager.tileSize,this.meshSize=128'),
  # Beyond the Mercator tile limit, fade the stretched edge into a
  # schematic polar cap. Apply the same blend on draped terrain.
  (b'in vec2 v_pos0;in vec2 v_pos1;',b'in vec2 v_pos0;in vec2 v_pos1;in highp float v_pole;'),
  (b'out vec2 v_pos0;out vec2 v_pos1;void main() {',b'out vec2 v_pos0;out vec2 v_pos1;out highp float v_pole;void main() {v_pole=abs(a_pos.y)>32000.0?sign(a_pos.y):0.0;'),
  (b'color.a*=u_opacity;vec3 rgb=color.rgb;',b'color.a*=u_opacity;vec3 rgb=mix(color.rgb,v_pole<0.0?vec3(0.065,0.135,0.23):vec3(0.89,0.93,0.96),smoothstep(0.0,0.22,abs(v_pole)));'),
  (b'if (!u_is_globe_mode && v_fog_depth',b'if(u_is_globe_mode){float cap=max(-v_texture_pos.y/4.0,(v_texture_pos.y-1.0)/3.0);surface_color.rgb=mix(surface_color.rgb,v_texture_pos.y<0.0?vec3(0.065,0.135,0.23):vec3(0.89,0.93,0.96),smoothstep(0.0,0.22,cap));}if (!u_is_globe_mode && v_fog_depth'),
  # Use an infinite perspective far plane for the globe depth pass and
  # all three terrain passes. Derive Z from W after the large translation
  # to avoid independent float32 cancellation in the two matrix rows.
  (b'this._helper._nearZ=.5,this._helper._farZ=this.cameraToCenterDistance+2*e',b'this._helper._nearZ=8,this._helper._farZ=this.cameraToCenterDistance+2*e'),
  (b'if (u_projection_transition > 0.999) {return globePosition;}vec4 fallbackPosition=',b'globePosition.z=globePosition.w-16.0;if (u_projection_transition > 0.999) {return globePosition;}vec4 fallbackPosition='),
  # Visible-side 2D layers share terrain depth (w-16), while clipping Z > 1
  # still discards the far side of the globe.
  (b'globePosition.z=globeComputeClippingZ(elevatedPos)*globePosition.w;if (u_projection_transition > 0.999) {return globePosition;}',b'globePosition.z=u_projection_transition>0.999?(globeComputeClippingZ(elevatedPos)>1.0?globeComputeClippingZ(elevatedPos)*globePosition.w:globePosition.w-16.0):globeComputeClippingZ(elevatedPos)*globePosition.w;if (u_projection_transition > 0.999) {return globePosition;}'),
  # Globe billboard circles follow DEM elevation instead of sea level.
  (b'gl_Position=interpolateProjection(circle_center+extrude,corner_vector,0.0);',b'gl_Position=interpolateProjection(circle_center+extrude,corner_vector,ele);'),
  # A ray pointing away from Earth only intersects behind the camera.
  (b'rayPlanetIntersection(e,i){const a=t.b5(e,i),r=',b'rayPlanetIntersection(e,i){const a=t.b5(e,i);if(a>=0)return null;const r='),
  # Draped imagery without DEM bounds must cover the elevated camera target.
  (b'if(n/=t.bE,l/=t.bE,n+=1,l+=1',b'if(!r?.terrain)n=l=a;if(n/=t.bE,l/=t.bE,n+=1,l+=1'),
  (b'_${e.y}_${(null==a?void 0:a.terrain)?',b'_${e.y}_${Math.round(i)}_${(null==a?void 0:a.terrain)?'),
  (b'const n=t.bf(this._globeViewProjMatrixNoCorrectionInverted)',b'const n=new Float64Array(this._globeViewProjMatrixNoCorrectionInverted)'),
  (b't.O(i,i,[0,0,-e]);const o=t.bz()',b't.O(i,i,[0,0,-e*(1+this.elevation/t.bE)]);const o=t.bz()'),
  (b't.b0(this._cameraPosition,this._cameraPosition,[0,0,1])',b't.b0(this._cameraPosition,this._cameraPosition,[0,0,1+this.elevation/t.bE])'),
  (b'o=Math.cos(i)*a+1,s=1/Math.sqrt(r*r+o*o)',b'o=Math.cos(i)*a+1+this.elevation/t.bE,s=1/Math.sqrt(r*r+o*o)'),
  # Cache projected terrain tile coordinates until the terrain tile set changes.
  # Without this every visible regular tile clones TileIDs for every terrain tile
  # on every frame (256 raster tiles x 38 DEM tiles during tilt).
  (b'for(const e in this._tiles)a[e]||delete this._tiles[e];}freeRtt(e){',b'for(const e in this._tiles)a[e]||delete this._tiles[e];const s=this._renderableTilesKeys.join();if(this._terrainCoordsSig!==s){this._terrainCoordsSig=s,this._terrainCoordsCache&&this._terrainCoordsCache.clear()}}freeRtt(e){'),
  (b'getTerrainCoords(e,t){return t?this._getTerrainCoordsForTileRanges(e,t):this._getTerrainCoordsForRegularTile(e)}',b'getTerrainCoords(e,t){if(t)return this._getTerrainCoordsForTileRanges(e,t);let c=this._terrainCoordsCache;if(!c){c=new Map();Object.defineProperty(this,\'_terrainCoordsCache\',{value:c,writable:true})}const k=e.key;let r=c.get(k);if(!r){r=this._getTerrainCoordsForRegularTile(e);c.set(k,r)}return r}'),
  # Skip non-overlapping terrain tiles before cloning their TileIDs every frame.
  (b'for(const a of this._renderableTilesKeys){const r=this._tiles[a].tileID,o=e.clone(),s=t.bk();if(r.canonical.equals(e.canonical))',b'for(const a of this._renderableTilesKeys){const r=this._tiles[a].tileID;if(!r.canonical.equals(e.canonical)&&!r.canonical.isChildOf(e.canonical)&&!e.canonical.isChildOf(r.canonical))continue;const o=e.clone(),s=t.bk();if(r.canonical.equals(e.canonical))'),
  # Cache fallback DEM tile keys instead of allocating TileIDs on every draw.
  (b'getSourceTile(e,t){const i=this.tileManager._source;let a=e.overscaledZ-this.deltaZoom;if(a>i.maxzoom&&(a=i.maxzoom),a<i.minzoom)return;this._sourceTileCache[e.key]||(this._sourceTileCache[e.key]=e.scaledTo(a).key);let r=this.findTileInCaches(this._sourceTileCache[e.key]);if(!(null==r?void 0:r.dem)&&t)for(;a>=i.minzoom&&!(null==r?void 0:r.dem);)r=this.findTileInCaches(e.scaledTo(a--).key);return r}',b'getSourceTile(e,t){const i=this.tileManager._source;let a=e.overscaledZ-this.deltaZoom;if(a>i.maxzoom&&(a=i.maxzoom),a<i.minzoom)return;let c=this._sourceTileKeys;if(!c){c={};Object.defineProperty(this,\'_sourceTileKeys\',{value:c,writable:true})}const k=e.key+\'|\'+a+\'|\'+i.minzoom;let s=c[k];if(!s){s=c[k]=[];for(let z=a;z>=i.minzoom;z--)s.push(e.scaledTo(z).key)}let r=this.findTileInCaches(s[0]);if(!(null==r?void 0:r.dem)&&t)for(let j=1;j<s.length&&!(null==r?void 0:r.dem);j++)r=this.findTileInCaches(s[j]);return r}')
 ]:
  assert data.count(old)==1,old
  data=data.replace(old,new)
 path.write_bytes(data)
def patch_terrain_perf(path):
 data=path.read_bytes()
 # MapLibre 5.15 globe/vertical-perspective distanceToTileWrapX compares the
 # tile-local delta against 1 instead of tileSize, so pitched terrain selects
 # too many render-to-texture tiles. Fixed upstream in 6.x.
 old=b's=o<0?Math.min(-o,1+o-r):o>1?Math.min(Math.max(o-r,0),1-o):0'
 new=b's=o<0?Math.min(-o,1+o-r):o>r?Math.min(Math.max(o-r,0),1-o):0'
 assert data.count(old)==1, old
 data=data.replace(old,new)
 # Decouple the terrain RTT tile grid from source raster LOD. 6.x removed
 # calculateTileZoom here; GeoLoom's detailed DEM LOD otherwise multiplies
 # terrain render-target tiles by an order of magnitude.
 old=b',calculateTileZoom:this.tileManager._source.calculateTileZoom'
 assert data.count(old)==1, old
 data=data.replace(old,b'')
 # Share one depth/stencil framebuffer between all RTT color textures (6.x
 # design). Per-tile FBO creation stalled ANGLE/Vulkan for 10-100ms per texture
 # during initial terrain load and pitch gestures.
 start=data.index(b'class as{constructor(e,t,i){this._context=e')
 end=data.index(b'const rs={background:!0',start)
 pool=r'''class as{constructor(e,t,i){this._context=e;this._size=t;this._tileSize=i;this._objects=[];this._recentlyUsed=[];this._stamp=0;}destruct(){for(const e of this._objects)e.texture.destroy();}_createObject(e){const a=new t.T(this._context,{width:this._tileSize,height:this._tileSize,data:null},this._context.gl.RGBA);return a.bind(this._context.gl.LINEAR,this._context.gl.CLAMP_TO_EDGE),this._context.extTextureFilterAnisotropic&&this._context.gl.texParameterf(this._context.gl.TEXTURE_2D,this._context.extTextureFilterAnisotropic.TEXTURE_MAX_ANISOTROPY_EXT,this._context.extTextureFilterAnisotropicMax),{id:e,fbo:null,texture:a,stamp:-1,inUse:!1}}getObjectForId(e){return this._objects[e]}useObject(e){e.inUse=!0,this._recentlyUsed=this._recentlyUsed.filter((t=>e.id!==t)),this._recentlyUsed.push(e.id);}stampObject(e){e.stamp=++this._stamp;}getOrCreateFreeObject(){for(const e of this._recentlyUsed)if(!this._objects[e].inUse)return this._objects[e];for(const o of this._objects)if(!o.inUse)return o;if(this._objects.length>=this._size)throw new Error("No free RenderPool available, call freeAllObjects() required!");const e=this._createObject(this._objects.length);return this._objects.push(e),e}freeObject(e){e.inUse=!1;}freeAllObjects(){for(const e of this._objects)this.freeObject(e);}isFull(){return !(this._objects.length<this._size)&&!1===this._objects.some((e=>!e.inUse))}}'''.encode()
 data=data[:start]+pool+data[end:]
 old=b'constructor(e,t){this.painter=e,this.terrain=t,this.pool=new as(e.context,30,t.tileManager.tileSize*t.qualityFactor);}destruct(){this.pool.destruct();}'
 new=b'constructor(e,t){this.painter=e;this.terrain=t;this._rttSize=t.tileManager.tileSize*t.qualityFactor;this.pool=new as(e.context,48,this._rttSize);for(let k=0;k<40;k++)this.pool._objects.push(this.pool._createObject(k));const c=e.context;this._rttFbo=c.createFramebuffer(this._rttSize,this._rttSize,!0,!0);this._rttFbo.depthAttachment.set(c.createRenderbuffer(c.gl.DEPTH_STENCIL,this._rttSize,this._rttSize));}destruct(){this.pool.destruct();this._rttFbo&&(this._rttFbo.destroy(),this._rttFbo=null);const p=this.painter;if(p&&p._hillshadeFbo){p._hillshadeFbo.destroy();p._hillshadeFbo=null;}if(p&&p._hillshadeTexPool){for(const tex of p._hillshadeTexPool)tex.destroy();p._hillshadeTexPool=null;}}'
 assert data.count(old)==1, old
 data=data.replace(old,new)
 # Share one hillshade framebuffer and recycle texture targets between DEM
 # tiles. Creating a per-tile FBO ran checkFramebufferStatus during gestures
 # and stalled ANGLE for 20-250ms; the texture stays per tile because it is
 # sampled during draping.
 old=b'let m=a.fbo;if(!m){const e=new t.T(l,{width:d,height:d,data:null},c.RGBA);e.bind(c.LINEAR,c.CLAMP_TO_EDGE),m=a.fbo=l.createFramebuffer(d,d,!0,!1),m.colorAttachment.set(e.texture);}'
 new=b'let m=a.fbo;if(!m){const mp=e.style&&e.style.map;if(mp&&mp.isMoving&&mp.isMoving())continue;const p=e._hillshadeTexPool||(e._hillshadeTexPool=[]);m=p.pop();if(!m){const now=performance.now();if(e._hillshadeFboAt&&now-e._hillshadeFboAt<45){setTimeout((()=>{mp&&mp.triggerRepaint&&mp.triggerRepaint();}),45);continue;}m=new t.T(l,{width:d,height:d,data:null},c.RGBA);m.bind(c.LINEAR,c.CLAMP_TO_EDGE);e._hillshadeFboAt=now;}a.fbo=m;}let fb=e._hillshadeFbo;if(!fb)fb=e._hillshadeFbo=l.createFramebuffer(d,d,!1,!1);fb.colorAttachment.set(a.fbo.texture);'
 assert data.count(old)==1, old
 data=data.replace(old,new)
 old=b'_.bindTexture(_.TEXTURE_2D,g.colorAttachment.get())'
 new=b'_.bindTexture(_.TEXTURE_2D,g.texture)'
 assert data.count(old)==1, old
 data=data.replace(old,new)
 old=b'e.fbo&&(e.fbo.destroy(),delete e.fbo)'
 new=b'e.fbo&&(this.map&&this.map.terrain&&(this.map.terrain._geoLoomBvRev=(this.map.terrain._geoLoomBvRev||0)+1),this.map&&this.map.painter&&(this.map.painter._hillshadeTexPool||(this.map.painter._hillshadeTexPool=[]),this.map.painter._hillshadeTexPool.push(e.fbo),this.map.painter._hillshadeTexPool.length>64&&this.map.painter._hillshadeTexPool.shift().destroy()),delete e.fbo)'
 assert data.count(old)==1, old
 data=data.replace(old,new)
 # Cache terrain bounding volumes per frame only (keyed by camera elevation).
 # The OBB geometry depends only on the tile and its DEM min/max, so reuse it
 # until a DEM tile is uploaded or unloaded instead of recomputing dozens of
 # vertices and planes every frame during tilts.
 old=b'getTileBoundingVolume(e,t,i,a){const r=`${e.z}_${e.x}_${e.y}_${Math.round(i)}_${(null==a?void 0:a.terrain)?"t":""}`,o=this._cache.get(r);if(o)return o;const s=this._cachePrevious.get(r);if(s)return this._cache.set(r,s),s;const n=this._boundingVolumeFactory(e,t,i,a);return this._cache.set(r,n),this._hadAnyChanges=!0,n}}'
 new=(b'getTileBoundingVolume(e,t,i,a){const tr=a&&a.terrain;if(tr){'
      b'const c=tr._geoLoomBvCache||(tr._geoLoomBvCache=new Map());'
      b'const k=()=>e.z+"_"+e.x+"_"+e.y+"_"+t+"_"+(tr._geoLoomBvRev||0)+"_"+(tr.exaggeration||1);'
      b'let v=c.get(k());if(!v){v=this._boundingVolumeFactory(e,t,i,a);if(c.size>16384)c.clear();c.set(k(),v);}return v;}'
      b'const r=`${e.z}_${e.x}_${e.y}_${Math.round(i)}_${(null==a?void 0:a.terrain)?"t":""}`,o=this._cache.get(r);if(o)return o;'
      b'const s=this._cachePrevious.get(r);if(s)return this._cache.set(r,s),s;'
      b'const n=this._boundingVolumeFactory(e,t,i,a);return this._cache.set(r,n),this._hadAnyChanges=!0,n}}')
 assert data.count(old)==1, old
 data=data.replace(old,new)
 old=b'if(i&&i.dem&&(!i.demTexture||i.needsTerrainPrepare)){const e=this.painter.context;'
 new=b'if(i&&i.dem&&(!i.demTexture||i.needsTerrainPrepare)){this._geoLoomBvRev=(this._geoLoomBvRev||0)+1;const e=this.painter.context;'
 assert data.count(old)==1, old
 data=data.replace(old,new)
 # Batch camera property updates in _applyUpdatedTransform. Every setter used
 # to recalculate both globe and mercator projection matrices; a terrain ease
 # ran that chain several times per frame. Reuse one scratch transform and
 # defer the matrix rebuild until all changed properties are applied.
 old=b'_calcMatrices(){if(this._width&&this._height){this._pixelsToGLUnits='
 new=b'_calcMatrices(){if(this._batchCalc){this._batchDirty=!0;return;}if(this._width&&this._height){this._pixelsToGLUnits='
 assert data.count(old)==1, old
 data=data.replace(old,new)
 old=(b'_applyUpdatedTransform(e){const t=[];if(t.push((e=>this._elevateCameraIfInsideTerrain(e))),this.transformCameraUpdate&&t.push((e=>this.transformCameraUpdate(e))),!t.length)return;'
      b'const i=e.clone();for(const e of t){const t=i.clone(),{center:a,zoom:r,roll:o,pitch:s,bearing:n,elevation:l}=e(t);'
      b'a&&t.setCenter(a),void 0!==l&&t.setElevation(l),void 0!==r&&t.setZoom(r),void 0!==o&&t.setRoll(o),void 0!==s&&t.setPitch(s),void 0!==n&&t.setBearing(n),i.apply(t);}this.transform.apply(i);}')
 new=(b'_applyUpdatedTransform(e){const c=[];c.push((e=>this._elevateCameraIfInsideTerrain(e)));'
      b'this.transformCameraUpdate&&c.push((e=>this.transformCameraUpdate(e)));if(!c.length)return;const i=e.clone();'
      b'for(const fn of c){const {center:a,zoom:r,roll:o,pitch:s,bearing:n,elevation:l}=fn(i);'
      b'const h=i._helper;h._batchCalc=true;h._batchDirty=false;'
      b'a&&i.setCenter(a),void 0!==l&&i.setElevation(l),void 0!==r&&i.setZoom(r),void 0!==o&&i.setRoll(o),void 0!==s&&i.setPitch(s),void 0!==n&&i.setBearing(n);'
      b'h._batchCalc=false;if(h._batchDirty){h._batchDirty=false;h._calcMatrices();}}'
      b'this.transform.apply(i);}')
 assert data.count(old)==1, old
 data=data.replace(old,new)
 # The depth pass feeds terrain occlusion/atmosphere, but the coordinates pass
 # is only read by click/scale queries. Skip only the coords pass while moving
 # (marking the terrain dirty so it runs on the first frame at rest).
 old2=b'}(this,this.style.map.terrain),function(e,i){const a=e.context,r=a.gl,o=e.transform,s=Qt.unblended,n=new ti(r.LEQUAL,ti.ReadWrite,[0,1]),l=i.getCoordsTexture()'
 new2=b'}(this,this.style.map.terrain),(this.style.map.isMoving&&this.style.map.isMoving()&&!e?(this.terrainFacilitator.dirty=true):function(e,i){const a=e.context,r=a.gl,o=e.transform,s=Qt.unblended,n=new ti(r.LEQUAL,ti.ReadWrite,[0,1]),l=i.getCoordsTexture()'
 assert data.count(old2)==1, old2
 data=data.replace(old2,new2)
 old3=b'}a.bindFramebuffer.set(null),a.viewport.set([0,0,e.width,e.height]);}(this,this.style.map.terrain));}renderLayer(e,i,a,r,o){'
 new3=b'}a.bindFramebuffer.set(null),a.viewport.set([0,0,e.width,e.height]);}(this,this.style.map.terrain)));}renderLayer(e,i,a,r,o){'
 assert data.count(old3)==1, old3
 data=data.replace(old3,new3)

 # Prioritize local and central images within MapLibre's concurrency limit.
 old=b'i.push({abortController:a,requestParameters:e,supportImageRefresh:r,state:"queued",onError:e=>{s(e);},onSuccess:e=>{o(e);}}),n();'
 new=b'(()=>{const job={abortController:a,requestParameters:e,supportImageRefresh:r,state:"queued",onError:e=>{s(e);},onSuccess:e=>{o(e);}};const priority=globalThis.geoLoomImagePriority?.(e.url)||0;if(priority)i.unshift(job);else i.push(job);n();})();'
 assert data.count(old)==1, old
 data=data.replace(old,new)

 # Share covering-tile selection results between sources with identical
 # options (notably route/draw and borders/cities) within a single frame.
 old=b'_updateSources(e){for(const t in this.tileManagers)this.tileManagers[t].update(e,this.map.terrain);}'
 new=b'_updateSources(e){e._geoLoomIeCache=new Map();for(const t in this.tileManagers)this.tileManagers[t].update(e,this.map.terrain);}'
 assert data.count(old)==1, old
 data=data.replace(old,new)
 start=data.index(b'Ie(e,{tileSize:this.usedForTerrain?this.tileSize:this._source.tileSize,')
 end=data.index(b'})',start)+2
 new=(b'(()=>{const o={tileSize:this.usedForTerrain?this.tileSize:this._source.tileSize,minzoom:this._source.minzoom,'
      b'maxzoom:"vector"===this._source.type&&void 0!==this.map._zoomLevelsToOverscale?e.maxZoom-this.map._zoomLevelsToOverscale:this._source.maxzoom,'
      b'roundZoom:!this.usedForTerrain&&this._source.roundZoom,reparseOverscaled:this._source.reparseOverscaled,terrain:i,calculateTileZoom:this._source.calculateTileZoom};'
      b'const c=e._geoLoomIeCache;if(c&&!o.calculateTileZoom){const k=o.tileSize+"|"+o.minzoom+"|"+o.maxzoom+"|"+(o.roundZoom?1:0)+"|"+(o.reparseOverscaled?1:0)+"|"+(o.terrain?"t":"");'
      b'let v=c.get(k);if(!v){v=Ie(e,o);c.set(k,v);}return v;}return Ie(e,o);})()')
 data=data[:start]+new+data[end:]
 # Do not issue new GPU projection-error measurements while the camera moves;
 # let a pending PBO readback finish, then measure again at rest.
 old=b'r.updateGPUdependent({context:this.context,useProgram:e=>this.useProgram(e)})'
 new=b'r.updateGPUdependent({context:this.context,useProgram:e=>this.useProgram(e),moving:this.style.map&&this.style.map.isMoving?this.style.map.isMoving():false})'
 assert data.count(old)==1, old
 data=data.replace(old,new)
 old=b'r=this._errorMeasurement.updateErrorLoop(i,a)'
 new=b'r=this._errorMeasurement.updateErrorLoop(i,a,e.moving)'
 assert data.count(old)==1, old
 data=data.replace(old,new)
 # 5.15 re-runs the PBO readback every ~10 frames forever, stalling ANGLE
 # Vulkan with getBufferSubData and keeping dirty frames alive at rest.
 old=b'updateErrorLoop(e,t){const i=this._updateCount;return this._readbackQueue?i>=this._readbackQueue.frameNumberIssued+this._readbackWaitFrames&&this._tryReadback():i>=this._lastReadbackFrame+this._measureWaitFrames&&this._renderErrorTexture(e,t),this._updateCount++,this._measuredError}'
 new=b'updateErrorLoop(e,t,p){const i=this._updateCount;if(this._readbackQueue){i>=this._readbackQueue.frameNumberIssued+this._readbackWaitFrames&&this._tryReadback();}else if(!p&&(this._lastQueryY===void 0||Math.abs(this._lastQueryY-e)>1e-7||Math.abs(this._lastQueryT-t)>1e-7)){if(i>=this._lastReadbackFrame+this._measureWaitFrames){this._lastQueryY=e;this._lastQueryT=t;this._renderErrorTexture(e,t);}}this._updateCount++;return this._measuredError}'
 assert data.count(old)==1, old
 data=data.replace(old,new)
 # RenderToTexture: build fingerprints only for visible RTT layers, and keep
 # cached terrain textures while moving. Refresh one stale tile per moving
 # frame and three once the camera settles instead of clearing
 # every stack whenever one source tile arrives.
 start=data.index(b'prepareForRender(e,t){this._stacks=[]')
 end=data.index(b'const ss={',start)
 body=r'''prepareForRender(e,t){
 this._stacks=[];this._prevType=null;this._rttTiles=[];this._rttPending=false;
 this._renderableTiles=this.terrain.tileManager.getRenderableTiles();
 this._renderableLayerIds=e._order.filter(i=>!e._layers[i].isHidden(t));
 const sig=this._renderableLayerIds.map(id=>rs[e._layers[id].type]?id:'|').join('|').replace(/\|+/g,'|');
 const reset=this._rttOrderSig!==sig;this._rttOrderSig=sig;
 this._rttBudget=e.map&&e.map.isMoving&&e.map.isMoving()?1:3;
 this._coordsAscending={};this._coordsAscendingStr={};
 for(const id of this._renderableLayerIds){
  const l=e._layers[id],s=l.source;
  if(!s||!rs[l.type]||this._coordsAscendingStr[s]!==undefined)continue;
  const tm=e.tileManagers[s];if(!tm)continue;
  this._coordsAscending[s]={};
  const src=tm.getSource(),ranges=src instanceof te?src.terrainTileRanges:null;
  for(const c of tm.getVisibleCoordinates()){
   const keys=this.terrain.tileManager.getTerrainCoords(c,ranges);
   for(const k in keys){const a=this._coordsAscending[s];(a[k]||(a[k]=[])).push(keys[k]);}
  }
  const m=this._coordsAscendingStr[s]={};
  for(const k in this._coordsAscending[s])m[k]=this._coordsAscending[s][k].map(c=>c.key).sort().join();
 }
 for(const r of this._renderableTiles){
  if(reset){r.rtt=[];r.rttCoords={};}
  let dirty=false;
  for(const s in this._coordsAscendingStr){const fp=this._coordsAscendingStr[s][r.tileID.key];if(fp&&fp!==r.rttCoords[s]){dirty=true;break;}}
  r._rttDirty=dirty;
 }
}
renderLayer(e,i){
 if(e.isHidden(this.painter.transform.zoom))return false;
 const a=Object.assign(Object.assign({},i),{isRenderingToTexture:true}),r=e.type,o=this.painter,s=this._renderableLayerIds[this._renderableLayerIds.length-1]===e.id;
 if(rs[r]){
  if(!this._prevType||!rs[this._prevType])this._stacks.push([]);
  this._prevType=r;this._stacks[this._stacks.length-1].push(e.id);
  if(!s)return true;
 }
 if(rs[this._prevType]||rs[r]&&s){
  this._prevType=r;
  const stack=this._stacks.length-1,layers=this._stacks[stack]||[];
  for(const tile of this._renderableTiles){
   if(this.pool.isFull()){Ur(this.painter,this.terrain,this._rttTiles,a);this._rttTiles=[];this.pool.freeAllObjects();}
   this._rttTiles.push(tile);
   let obj=null;
   if(tile.rtt[stack]){const c=this.pool.getObjectForId(tile.rtt[stack].id);if(c.stamp===tile.rtt[stack].stamp)obj=c;}
   if(obj){
    this.pool.useObject(obj);
    if(!tile._rttDirty||this._rttBudget<=0){if(tile._rttDirty)this._rttPending=true;continue;}
    this._rttBudget--;
    this.pool.stampObject(obj);tile.rtt[stack]={id:obj.id,stamp:obj.stamp};
   }else{
    obj=this.pool.getOrCreateFreeObject();this.pool.useObject(obj);this.pool.stampObject(obj);tile.rtt[stack]={id:obj.id,stamp:obj.stamp};
   }
   o.context.bindFramebuffer.set(this._rttFbo.framebuffer);o.context.gl.framebufferTexture2D(o.context.gl.FRAMEBUFFER,o.context.gl.COLOR_ATTACHMENT0,o.context.gl.TEXTURE_2D,obj.texture.texture,0);o.context.clear({color:t.bp.transparent,stencil:0});o.currentStencilSource=void 0;
   for(let li=0;li<layers.length;li++){
    const layer=o.style._layers[layers[li]],coords=layer.source?this._coordsAscending[layer.source][tile.tileID.key]:[tile.tileID];
    o.context.viewport.set([0,0,this._rttSize,this._rttSize]);o._renderTileClippingMasks(layer,coords,true);o.renderLayer(o,o.style.tileManagers[layer.source],layer,coords,a);
    if(layer.source&&this._coordsAscendingStr[layer.source])tile.rttCoords[layer.source]=this._coordsAscendingStr[layer.source][tile.tileID.key];
   }
   tile._rttDirty=false;
  }
  Ur(this.painter,this.terrain,this._rttTiles,a);this._rttTiles=[];this.pool.freeAllObjects();
  if(this._rttPending){this._rttPending=false;const map=o.style&&o.style.map;setTimeout(()=>{if(map&&map.triggerRepaint)map.triggerRepaint();},0);}
  return rs[r];
 }
 return false;
}
}'''.encode()
 data=data[:start]+body+data[end:]
 # Cache the per source/terrain tile projection matrix and cloned TileID.
 # During a pitch gesture the RTT tile set changes every few frames; clearing
 # the whole coordinate cache still left thousands of clones/mat4.ortho calls.
 start=data.index(b'_getTerrainCoordsForRegularTile(e){const i={};for(const a of this._renderableTilesKeys)')
 end=data.index(b'_getTerrainCoordsForTileRanges',start)
 body=r'''_getTerrainCoordsForRegularTile(e){const i={};let c=this._terrainPairCache;if(!c){c=new Map();Object.defineProperty(this,'_terrainPairCache',{value:c,writable:true})}if(c.size>8192)c.clear();const src=e.key;for(const a of this._renderableTilesKeys){const r=this._tiles[a].tileID;if(!r.canonical.equals(e.canonical)&&!r.canonical.isChildOf(e.canonical)&&!e.canonical.isChildOf(r.canonical))continue;const pk=src+'|'+a;let o=c.get(pk);if(!o){o=e.clone();const s=t.bk();if(r.canonical.equals(e.canonical))t.c7(s,0,t.a5,t.a5,0,0,1);else if(r.canonical.isChildOf(e.canonical)){const i=r.canonical.z-e.canonical.z,d=r.canonical.x-(r.canonical.x>>i<<i),y=r.canonical.y-(r.canonical.y>>i<<i),n=t.a5/2**i;t.c7(s,0,n,n,0,0,1);t.O(s,s,[-d*n,-y*n,0]);}else{const i=e.canonical.z-r.canonical.z,d=e.canonical.x-(e.canonical.x>>i<<i),y=e.canonical.y-(e.canonical.y>>i<<i),n=t.a5/2**i;t.c7(s,0,t.a5,t.a5,0,0,1);t.O(s,s,[d*n,y*n,0]);t.Q(s,s,[1/2**i,1/2**i,0]);}o.terrainRttPosMatrix32f=new Float32Array(s);c.set(pk,o)}i[a]=o}return i}'''.encode()
 data=data[:start]+body+data[end:]
 path.write_bytes(data)
patch_globe(out/'maplibre-gl.js')
patch_terrain_perf(out/'maplibre-gl.js')

def patch_terrain_precision(path):
    # Rebase the three terrain passes in double precision before uploading float32
    # uniforms. At z16 adding offsets to world coordinates loses several pixels.
    data = path.read_bytes()
    marker = b'getProjectionData(e){const t=this._mercatorTransform.getProjectionData(e)'
    assert data.count(marker) == 1
    method = b"""
    getProjectionData(options){
      const p=this.geoProjectionData(options);
      if(!options.geoTerrain||p.projectionTransition!==1||options.overscaledTileID.canonical.z<12)return p;
      const [x,y,step]=p.tileMercatorCoords;
      const lon=2*Math.PI*(x+4096*step-.5);
      const lat=Math.atan(Math.sinh(Math.PI*(1-2*(y+4096*step))));
      const a=Math.sin(lon),b=Math.cos(lon),s=Math.sin(lat),c=Math.cos(lat);
      const m=this._verticalPerspectiveTransform.modelViewProjectionMatrix;
      const local=new Float32Array(16),radius=6371008.8;
      for(let i=0;i<4;i++){
        const X=m[i],Y=m[i+4],Z=m[i+8],horizontal=a*X+b*Z;
        const up=c*horizontal+s*Y;
        local[i]=(b*X-a*Z)/radius;
        local[i+4]=(c*Y-s*horizontal)/radius;
        local[i+8]=up/radius;
        local[i+12]=up+m[i+12];
      }
      p.mainMatrix=local;
      p.clippingPlane=[c,s,step*2*Math.PI,10];
      return p;
    }
    """
    data = data.replace(marker, b''.join(line.strip() for line in method.splitlines()) + marker.replace(b'getProjectionData',b'geoProjectionData',1))
    for tile, count in [(b'a',1),(b'e',2)]:
        call = b'.getProjectionData({overscaledTileID:'+tile+b'.tileID,applyTerrainMatrix:!1,applyGlobeMatrix:!0})'
        assert data.count(call) == count
        data = data.replace(call, call.replace(b'{overscaled',b'{geoTerrain:true,overscaled'))
    # The clipping plane is unused in the close terrain passes. Its w sentinel
    # selects the local east/north/up expansion about the tile centre. Retain
    # second order terms for curvature and the change in Mercator scale.
    marker = b'vec4 projectTileFor3D(vec2 posInTile,float elevation) {vec3 spherePos='
    assert data.count(marker) == 1
    shader = b"""
      if(u_projection_clipping_plane.w==10.0){
        vec2 d=(posInTile-4096.0)*vec2(1.0,-1.0)*u_projection_clipping_plane.z;
        float c=u_projection_clipping_plane.x,s=u_projection_clipping_plane.y;
        float r=GLOBE_RADIUS+elevation;
        float east=r*c*d.x*(1.0-s*d.y);
        float north=r*c*(d.y+0.5*s*(d.x*d.x-d.y*d.y));
        float up=elevation-0.5*r*c*c*dot(d,d);
        vec4 clip=u_projection_matrix*vec4(east,north,up,1.0);
        clip.z=clip.w-16.0;
        return clip;
      }
    """
    data = data.replace(marker,marker.replace(b'vec3 spherePos=',b''.join(line.strip() for line in shader.splitlines())+b'vec3 spherePos='))
    path.write_bytes(data)

patch_terrain_precision(out/'maplibre-gl.js')

def patch_river_banks(path):
    data = path.read_bytes()
    source = pathlib.Path(__file__).with_name('shortbread-rivers.js').read_bytes()
    helper = b''.join(line.strip() for line in source.splitlines() if not line.strip().startswith(b'//'))
    old = b'class Vu{constructor(t,e){this.layers=t.readFields(Cu,{},e);}}'
    feature = b'return new Mu(this._pbf,e,this.extent,this._keys,this._values)'
    assert data.count(old) == data.count(feature) == 1
    data = data.replace(old, helper + old[:-2] + b'geoRiverBanks(this.layers);}}')
    path.write_bytes(data.replace(feature, b'const f=' + feature[7:] +
        b';if(this.geoRiverIndices?.has(t)||this.geoRiverAreas?.has(f.properties.way_area))f.properties.kind="river";return f'))

patch_river_banks(out/'maplibre-gl.js')

def patch_horizon_tiles(path):
    # tan(pitch) flips sign past the horizon. Unprojecting that screen point
    # then selects tiles around a remote horizon instead of below the eye.
    data = path.read_bytes()
    old = b'o=e.screenPointToMercatorCoordinate(e.getCameraPoint())'
    new = b"""o=e.isGlobeRendering&&e.pitch>=85?(()=>{
      const [x,y,z]=e.cameraPosition;
      return t.a9.fromLngLat([Math.atan2(x,z)*180/Math.PI,Math.atan2(y,Math.hypot(x,z))*180/Math.PI])
    })():e.screenPointToMercatorCoordinate(e.getCameraPoint())"""
    assert data.count(old) == 1
    data = data.replace(old,b''.join(line.strip() for line in new.splitlines()))
    # At exactly 90 degrees the default terrain LOD divides by zero.
    old = b'g=Math.abs(s.z-o.z),v=Math.hypot(f,g)'
    assert data.count(old) == 1
    path.write_bytes(data.replace(old,b'g=Math.max(1e-10,Math.abs(s.z-o.z)),v=Math.hypot(f,g)'))

patch_horizon_tiles(out/'maplibre-gl.js')

def patch_camera_controls(path):
    data = path.read_bytes()
    # GeoLoom extends the native pitch past 85 degrees. The center ray can
    # miss the globe entirely. Zoom about the existing target in this range.
    for old, new in [
        (b'o&&!r.isPointOnMapSurface(u)&&(u=r.centerPoint)',
         b'o&&(r.pitch>85||!r.isPointOnMapSurface(u))&&(u=r.centerPoint)'),
        (b'const a=e.around,r=i.screenPointToLocation(a);',
         b'const a=e.around,r=i.pitch>85?null:i.screenPointToLocation(a);'),
        (b'const s=i.zoom-o;if(0===s)return;const n=t.bK(i.center.lng,r.lng)',
         b'const s=i.zoom-o;if(!r||0===s)return;const n=t.bK(i.center.lng,r.lng)'),
        # Propagate the original exception but release the queue for the next frame.
        (b'for(const i of t)if(!i.cancelled&&(i.callback(e),this._cleared))break;this._cleared=!1,this._currentlyRunning=!1;',
         b'try{for(const i of t)if(!i.cancelled&&(i.callback(e),this._cleared))break;}finally{this._cleared=!1,this._currentlyRunning=!1;}'),
    ]:
        assert data.count(old) == 1, old
        data = data.replace(old, new)
    path.write_bytes(data)

patch_camera_controls(out/'maplibre-gl.js')

def patch_local_geojson(path):
    # Keep the source URL for immutable local catalogues. Explicit getData()
    # still reads the complete dataset back from the worker on demand.
    data = path.read_bytes()
    old = b'return t.request&&(o.data=e),'
    assert data.count(old) == 1
    path.write_bytes(data.replace(old, b'return t.request&&!["cities","land","lakes","rivers","borders"].includes(t.source)&&(o.data=e),'))

patch_local_geojson(out/'maplibre-gl.js')

def patch_dem_reload(path):
    # A live DEM actor must decode the replacement too, otherwise a source
    # reload leaves the old elevations in place and never reaches loaded.
    data = path.read_bytes()
    old = b'if(!e.actor||"expired"===e.state){e.actor=this.dispatcher.getActor();const t=yield e.actor.sendAsync({type:"LDT"'
    new = b'{e.actor??=this.dispatcher.getActor();const t=yield e.actor.sendAsync({type:"LDT"'
    assert data.count(old) == 1
    path.write_bytes(data.replace(old, new))
patch_dem_reload(out/'maplibre-gl.js')

def patch_camera_coverage(path):
    data = path.read_bytes()
    # Resolve the globe eye once per covering pass. The DEM manager is also
    # updated immediately after _updateSources by the terrain renderer.
    for old, new in [
        (b'function Ie(e,i){const a=', b'function Ie(e,i){const eye=i.calculateTileZoom&&e.isGlobeRendering?e.cameraPosition:null;const a='),
        (b',C,g,v,e.fov)),I=', b',C,g,v,e.fov,T,eye)),I='),
        (b'for(const t in this.tileManagers)this.tileManagers[t].update(e,this.map.terrain);',
         b'for(const t in this.tileManagers){const manager=this.tileManagers[t];if(manager!==this.map.terrain?.tileManager.tileManager)manager.update(e,this.map.terrain);}')
    ]:
        assert data.count(old) == 1, old
        data = data.replace(old, new)
    path.write_bytes(data)

patch_camera_coverage(out/'maplibre-gl.js')
