import struct
from pathlib import Path
p=Path(__file__).resolve().parent
sizes=[16,24,32,48,64,128,256]
head=struct.pack('<HHH',0,1,len(sizes))
data=b''
for size in sizes:
 b=(p/f'{size}.png').read_bytes()
 assert struct.unpack('>II',b[16:24])==(size,size)
 head+=struct.pack('<BBBBHHII',size%256,size%256,0,0,1,32,len(b),6+16*len(sizes)+len(data))
 data+=b
(p.parent/'app/GeoLoom.ico').write_bytes(head+data)
