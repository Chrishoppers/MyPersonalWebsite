from PIL import Image
import numpy as np
from pathlib import Path
p=Path(__file__).resolve().parent/'glyphs'
names=['C','h','r','i','s','H','o','p','p','e','r']
for j,nm in enumerate(names):
    sk=np.array(Image.open(p/f"{j:02d}-{nm}-skel-raw.png"))>127
    pts=np.argwhere(sk); s=set(map(tuple,pts))
    ends=[]; junc=[]
    for y,x in s:
        deg=sum((y+dy,x+dx) in s for dy in (-1,0,1) for dx in (-1,0,1) if dy or dx)
        if deg==1: ends.append((x,y))
        elif deg>=3: junc.append((x,y))
    print(j,nm,"endpoints",sorted(ends),"junctions raw",len(junc),junc[:25])
