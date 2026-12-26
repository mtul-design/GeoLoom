"""Run with python-qgis-ltr.bat after test_exchange.py and tests/exchange."""
import os
import tempfile
from pathlib import Path
os.environ['QT_QPA_PLATFORM']='offscreen'
from qgis.core import Qgis, QgsApplication, QgsVectorLayer, QgsWkbTypes

ROOT=Path('artifacts/exchange').resolve()
EXPECTED={'Отрезок':[(37.618423,55.751244),(37.62356,55.75)],
          'Путь':[(37.6,55.76),(37.61,55.75),(37.62,55.759),(37.625,55.751)]}

def read(name,uri,provider='ogr'):
    layer=QgsVectorLayer(uri,name,provider)
    assert layer.isValid(),(name,layer.error().summary(),layer.dataProvider(),QgsApplication.pluginPath())
    assert layer.crs().authid()=='EPSG:4326',(name,layer.crs().authid())
    paths={}
    ids={}
    for feature in layer.getFeatures():
        title=feature['name']
        points=[(p.x(),p.y()) for p in feature.geometry().vertices()]
        if name=='csv':
            assert len(points)==1
            key=str(feature['id'])
            assert ids.setdefault(key,title)==title
            paths.setdefault(title,[]).append((int(feature['order']),points[0]))
        else:
            assert title not in paths
            assert feature.geometry().type()==QgsWkbTypes.LineGeometry
            paths[title]=points
    if name=='csv':
        assert len(ids)==2
        for title,items in paths.items():
            items.sort()
            assert [i for i,_ in items]==list(range(1,len(items)+1))
            paths[title]=[p for _,p in items]
    return paths

def check(name,paths):
    assert set(paths)==set(EXPECTED),(name,paths)
    for title,reference in EXPECTED.items():
        assert len(paths[title])==len(reference),(name,title,paths)
        for actual,expected in zip(paths[title],reference):
            assert all(abs(a-e)<=0.000001 for a,e in zip(actual,expected)),(name,title,actual,expected)
    print(name,'2 and 4 vertices, names, WGS84 OK')

def run():
    path=(ROOT/'lines').as_posix()
    for ext in ['geojson','kml','gpkg']:
        check(ext,read(ext,path+'.'+ext))
    check('zip',read('zip','/vsizip/'+path+'.zip/geoloom.shp'))
    check('csv',read('csv',(ROOT/'lines.csv').as_uri()+'?type=csv&xField=lon&yField=lat&crs=EPSG:4326&encoding=UTF-8','delimitedtext'))
    routes=read('gpx',path+'.gpx|layername=routes')
    tracks=read('gpx',path+'.gpx|layername=tracks')
    assert set(routes)=={'Отрезок'} and set(tracks)=={'Путь'}
    check('gpx',dict(**routes,**tracks))

if __name__=='__main__':
    with tempfile.TemporaryDirectory(dir=ROOT) as folder:
        os.environ['QGIS_CUSTOM_CONFIG_PATH']=folder
        QgsApplication.setPrefixPath(os.environ['QGIS_PREFIX_PATH'], True)
        app=QgsApplication([],False,folder)
        app.initQgis()
        try:
            print('QGIS',Qgis.QGIS_VERSION)
            run()
        finally:
            app.exitQgis()
