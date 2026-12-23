"""Build the offline satellite fallback from the NASA July 2004 global composite."""
from pathlib import Path
import math, urllib.request
from PIL import Image
url='https://assets.science.nasa.gov/content/dam/science/esd/eo/images/bmng/bmng-base/july/world.200407.3x21600x10800.jpg'
path=Path('tools/blue-marble.jpg')
if not path.exists():urllib.request.urlretrieve(url,path)
Image.MAX_IMAGE_PIXELS=250000000
src=Image.open(path)
assert src.size==(21600,10800)
src.draft('RGB',(10800,5400))
src.load()
dst=Path('data/blue');dst.mkdir(exist_ok=True)
for z in range(5):
 n=2**z
 def row(i):return (0.5-math.atan(math.sinh(math.pi*(1-2*i/n)))/math.pi)*src.height
 for y in range(n):
  for x in range(n):
   im=Image.new('RGB',(512,512))
   for j in range(32):
    box=(x*src.width/n,row(y+j/32),(x+1)*src.width/n,row(y+(j+1)/32))
    im.paste(src.resize((512,16),Image.Resampling.BILINEAR,box),(0,16*j))
   im.save(dst/f'{z}-{x}-{y}.jpg',quality=87)
