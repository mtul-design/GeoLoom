from PIL import Image
import zipfile,io,math,base64,json
from pathlib import Path
src=Image.open(io.BytesIO(zipfile.ZipFile('tools/world.zip').read('NE2_50M_SR_W/NE2_50M_SR_W.tif'))).convert('RGB')
tiles={}
for z in range(5):
 n=2**z
 def row(i):return (0.5-math.atan(math.sinh(math.pi*(1-2*i/n)))/math.pi)*src.height
 for y in range(n):
  for x in range(n):
   im=Image.new('RGB',(512,512))
   for j in range(16):
    box=(x*src.width/n,row(y+j/16),(x+1)*src.width/n,row(y+(j+1)/16))
    im.paste(src.resize((512,32),Image.Resampling.BILINEAR,box),(0,32*j))
   b=io.BytesIO();im.save(b,'JPEG',quality=88)
   tiles[f'{z}/{x}/{y}']=base64.b64encode(b.getvalue()).decode()
Path('data/earth.js').write_text('window.earth='+json.dumps(tiles)+';',encoding='ascii')
