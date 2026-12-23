import urllib.request,tarfile,io,json,hashlib,base64,pathlib
d=json.load(urllib.request.urlopen('https://registry.npmjs.org/maplibre-gl/5.15.0'))
raw=urllib.request.urlopen(d['dist']['tarball']).read()
assert 'sha512-'+base64.b64encode(hashlib.sha512(raw).digest()).decode()==d['dist']['integrity']
t=tarfile.open(fileobj=io.BytesIO(raw))
out=pathlib.Path('vendor');out.mkdir(exist_ok=True)
for f in ['dist/maplibre-gl.js','dist/maplibre-gl.css','LICENSE.txt']:
 (out/pathlib.Path(f).name).write_bytes(t.extractfile('package/'+f).read())
print(d['version'],d['license'])
