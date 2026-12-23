import urllib.request,concurrent.futures, pathlib
def get(name):
 cat='cultural' if name in ['populated_places','admin_0_boundary_lines_land'] else 'physical'
 url=f'https://naturalearth.s3.amazonaws.com/10m_{cat}/ne_10m_{name}.zip'
 urllib.request.urlretrieve(url,'tools/'+name+'.zip')
 print(name,flush=True)
with concurrent.futures.ThreadPoolExecutor(5) as pool:list(pool.map(get,['land','lakes','rivers_lake_centerlines','populated_places','admin_0_boundary_lines_land']))

urllib.request.urlretrieve('https://naturalearth.s3.amazonaws.com/50m_raster/NE2_50M_SR_W.zip','tools/world.zip')
