"""Run from repo root. Convert Natural Earth to compact local GeoJSON in app/data.

Place labels (data/places.json) are built from GeoNames by prepare_places.py.
"""
import shapefile,json
from pathlib import Path
ROOT=Path(__file__).resolve().parents[1]
TOOLS=ROOT/'tools'
DATA=ROOT/'app'/'data'
def compact(a):
 if not a:return []
 if isinstance(a[0],(float,int)):return [round(n,5) for n in a]
 return [compact(b) for b in a]
for key,name in [('land','land'),('lakes','lakes'),('rivers','rivers_lake_centerlines'),('borders','admin_0_boundary_lines_land')]:
 features=[]
 for row in shapefile.Reader(str(TOOLS/(name+'.zip'))).iterShapeRecords():
  s=row.shape
  if key=='land':
   # Natural Earth splits land into many islands; retain each ring's winding.
   rings=[s.points[i:j] for i,j in zip(list(s.parts),list(s.parts[1:])+[len(s.points)])]
   polygons=[]
   for ring in rings:
    if shapefile.signed_area(ring)<0 or not polygons:polygons.append([ring])
    else:polygons[-1].append(ring)
   for poly in polygons:
    features.append(dict(type='Feature',geometry=dict(type='Polygon',coordinates=compact(poly)),properties={}))
   continue
  rec={k.lower():v for k,v in row.record.as_dict().items()}
  geom=s.__geo_interface__
  geom['coordinates']=compact(geom['coordinates'])
  prop={'title':rec.get('name_ru') or rec.get('name') or '', 'rank':rec.get('scalerank') or 0}
  if key=='rivers':prop['don']=rec.get('name') in ['Don','Donets'] and s.bbox[0]>35
  features.append(dict(type='Feature',geometry=geom,properties=prop))
 (DATA/(key+'.json')).write_text(json.dumps(dict(type='FeatureCollection',features=features),ensure_ascii=False,separators=(',',':')),encoding='utf8')
 print(key,len(features))
