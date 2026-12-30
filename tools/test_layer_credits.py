"""Catalog coverage, desktop link allowlist and map attribution filtering."""
import re
from playwright.sync_api import sync_playwright
import perf


def run(pw,port):
    perf.mock_assets()
    browser=pw.chromium.launch(channel="msedge",headless=True)
    _,p,errors=perf.open_page(browser,f"http://127.0.0.1:{port}/index.html",perf.Recorder(),
        layers=dict(terrain=False,base="satellite",satelliteMode="sentinel",space=False,contours=False))
    perf.wait_ready_idle(p)
    credits=p.evaluate("""()=>{
      const rows=LayersUI.layers.map(l=>[l.id,l.source,l.url,l.attribution||'']);
      const box={getSouth:()=>-5,getNorth:()=>5,getWest:()=>175,getEast:()=>-175};
      const items=[['West',-179],['East',178],['Outside',50],['East',178]].map(([attribution,x])=>({
       attribution,coverageAreas:[{bbox:[0,x,1,x+1],zoomMin:2,zoomMax:8}]
      }));
      return {rows,inside:regionalCredits(items,box,8),outside:regionalCredits(items,box,9),
        dialog:$('sourcesDialog').innerText||$('sourcesDialog').textContent,
        links:Array.from($('sourcesDialog').querySelectorAll('a'),e=>e.getAttribute('href'))}
    }""")
    rows=credits["rows"]
    print(len(rows),[r[0] for r in rows],flush=True)
    assert len(set(r[0] for r in rows))==len(rows)==33
    assert credits['inside']=='West, East' and not credits['outside']
    host=(perf.ROOT/'desktop'/'Program.cs').read_text(encoding="utf-8")
    for key,source,url,attr in rows:
        assert source and url and '"'+url+'"' in host,(key,source,url)
        if key in ['satellite','osm','osmOverlay','line','city','water','worldcover','night','contours'] or key.startswith(('temp','wind')):
            continue
        assert attr and not re.search('проверить|обычно',attr,re.I),key
    for url in credits['links']:
        assert '"'+url+'"' in host,url
    for name in ('World Imagery','Vantor','GeoNames','Natural Earth','OpenStreetMap','Mapzen','Mapterhorn',
        'DTM 2024','GEBCO','3D-LAKES','GLOBathy','HydroLAKES','DWD','WorldPop','OurAirports','NASA',
        'MODIS','VIIRS','ECMWF','SoilGrids','Macrostrat','Beck','USGS','WorldCover','JRC','DEM Global Mosaic',
        'OpenTopoMap','Copernicus','Transitous','EUMETSAT'):
        assert name in credits['dialog'],name
    assert not errors,errors[:2]
    browser.close()


if __name__=="__main__":
    srv,port=perf.start_server()
    try:
        with sync_playwright() as pw:
            run(pw,port)
    finally:
        srv.shutdown()
