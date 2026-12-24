import urllib.request,tarfile,io,json,hashlib,base64,pathlib
d=json.load(urllib.request.urlopen('https://registry.npmjs.org/maplibre-gl/5.15.0'))
raw=urllib.request.urlopen(d['dist']['tarball']).read()
assert 'sha512-'+base64.b64encode(hashlib.sha512(raw).digest()).decode()==d['dist']['integrity']
t=tarfile.open(fileobj=io.BytesIO(raw))
out=pathlib.Path('vendor');out.mkdir(exist_ok=True)
for f in ['dist/maplibre-gl.js','dist/maplibre-gl.css','LICENSE.txt']:
 (out/pathlib.Path(f).name).write_bytes(t.extractfile('package/'+f).read())
print(d['version'],d['license'])

# GeoLoom keeps the globe beyond the upstream z12 cutoff. Preserve double
# precision for frustum culling and move the globe camera above the DEM.
def patch_globe(path):
 data=path.read_bytes()
 for old,new in [
  # A ray pointing away from Earth only intersects behind the camera.
  (b'rayPlanetIntersection(e,i){const a=t.b5(e,i),r=',b'rayPlanetIntersection(e,i){const a=t.b5(e,i);if(a>=0)return null;const r='),
  # Draped imagery without DEM bounds must cover the elevated camera target.
  (b'if(n/=t.bE,l/=t.bE,n+=1,l+=1',b'if(!r?.terrain)n=l=a;if(n/=t.bE,l/=t.bE,n+=1,l+=1'),
  (b'_${e.y}_${(null==a?void 0:a.terrain)?',b'_${e.y}_${Math.round(i)}_${(null==a?void 0:a.terrain)?'),
  (b'const n=t.bf(this._globeViewProjMatrixNoCorrectionInverted)',b'const n=new Float64Array(this._globeViewProjMatrixNoCorrectionInverted)'),
  (b't.O(i,i,[0,0,-e]);const o=t.bz()',b't.O(i,i,[0,0,-e*(1+this.elevation/t.bE)]);const o=t.bz()'),
  (b't.b0(this._cameraPosition,this._cameraPosition,[0,0,1])',b't.b0(this._cameraPosition,this._cameraPosition,[0,0,1+this.elevation/t.bE])'),
  (b'o=Math.cos(i)*a+1,s=1/Math.sqrt(r*r+o*o)',b'o=Math.cos(i)*a+1+this.elevation/t.bE,s=1/Math.sqrt(r*r+o*o)')
 ]:
  assert data.count(old)==1,old
  data=data.replace(old,new)
 path.write_bytes(data)
patch_globe(out/'maplibre-gl.js')
