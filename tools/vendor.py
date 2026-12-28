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
patch_globe(out/'maplibre-gl.js')
