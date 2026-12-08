import struct as s
from pathlib import Path
import sys
p=Path(sys.argv[1]) if len(sys.argv)>1 else Path('synthetic-bng')
p.mkdir(parents=True,exist_ok=True)
w=h=400
tags=[]
def add(tag,t,fmt,*vals):
 tags.append((tag,t,len(vals),s.pack('<'+fmt,*vals)))
for tag,val in [(256,w),(257,h),(259,1),(262,2),(277,3),(278,h),(284,1)]: add(tag,3,'H',val)
add(258,3,'3H',8,8,8)
add(273,4,'I',0)
add(279,4,'I',w*h*3)
add(33550,12,'3d',0.5,0.5,0)
add(33922,12,'6d',0,0,0,450000,350200,0)
add(34735,3,'16H',1,1,0,3,1024,0,1,1,1025,0,1,1,3072,0,1,27700)
base=8+2+12*len(tags)+4
extra=b''
entries=[]
for tag,t,n,data in sorted(tags):
 if len(data)>4:
  at=base+len(extra)
  extra+=data
  data=s.pack('<I',at)
 entries.append((tag,s.pack('<HHI',tag,t,n),data.ljust(4,b'\0')))
pixels=bytes(c for y in range(h) for x in range(w) for c in ((130,142,151) if x%40==0 or y%40==0 else (43,55,64)))
(p/'synthetic.tif').write_bytes(b'II'+s.pack('<HIH',42,8,len(tags))+b''.join(head+(s.pack('<I',base+len(extra)) if tag==273 else data) for tag,head,data in entries)+b'\0'*4+extra+pixels)
(p/'synthetic.tfw').write_text('0.5\n0\n0\n-0.5\n450000.25\n350199.75\n')
points=[(40,40),(140,40),(140,140),(40,140),(60,60),(80,60),(80,80),(60,80),(90,40),(100,40),(100,140),(90,140),(120,120),(160,120),(160,160),(120,160),(60,70),(70,60),(70,70)]
(p/'synthetic.csv').write_text('Name,Easting,Northing\n'+''.join(f'P{i+1},{450000+x},{350000+y}\n' for i,(x,y) in enumerate(points)))
