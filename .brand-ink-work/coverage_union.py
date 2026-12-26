import json, numpy as np
from pathlib import Path
from PIL import Image,ImageDraw
root=Path(r"C:\Users\CSH\Desktop\1\.brand-ink-work"); s=json.load(open(root/"strokes.json")); names=['C','h','r','i','s','H','o','p','p','e','r']
for pct in [75,85,90,95,100]:
 print('\nPERCENTILE',pct)
 for j,nm in enumerate(names):
  if j==8: continue
  key=str(j); a=np.array(Image.open(root/f"glyphs/{j:02d}-{nm}-skel-raw.png")).astype(bool); m=np.array(Image.open(root/f"glyphs/{j:02d}-{nm}-mask.png").convert('L').resize((a.shape[1],a.shape[0]),Image.Resampling.LANCZOS))>110
  im=Image.new('L',(a.shape[1],a.shape[0]),0); dr=ImageDraw.Draw(im)
  for sto in s[key]:
   W=np.percentile(sto['widths'],pct)+10
   pts=[(float(x),float(y)) for x,y in sto['smooth']]
   dr.line(pts,fill=255,width=max(1,round(W/2)),joint='curve')
   r=W/4
   for x,y in [pts[0],pts[-1]]: dr.ellipse((x-r,y-r,x+r,y+r),fill=255)
  cov=(np.array(im)>0)&m
  print(nm,f'{cov.sum()/m.sum()*100:.1f}%',end='  ')
 print()
