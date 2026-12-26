import json, numpy as np
from pathlib import Path
from PIL import Image,ImageDraw
root=Path(r"C:\Users\CSH\Desktop\1\.brand-ink-work"); s=json.load(open(root/"strokes.json")); names=['C','h','r','i','s','H','o','p','p','e','r']
for j,nm in enumerate(names):
 key=str(j) if j!=8 else '7'
 if j==8: continue
 a=np.array(Image.open(root/f"glyphs/{j:02d}-{nm}-skel-raw.png")).astype(bool); m=np.array(Image.open(root/f"glyphs/{j:02d}-{nm}-mask.png").convert('L').resize((a.shape[1],a.shape[0]),Image.Resampling.LANCZOS))>110
 print('\n',nm,'maskpix',m.sum())
 for sto in s[key]:
  vals=np.array(sto['widths']); print(' stroke',sto['id'],'n',len(vals),end=' ')
  for label,f in [('p75',75),('p90',90),('p95',95),('max',100)]:
   W=np.percentile(vals,f)+8
   im=Image.new('L',(a.shape[1],a.shape[0]),0); dr=ImageDraw.Draw(im)
   pts=[(float(x),float(y)) for x,y in sto['smooth']]
   dr.line(pts,fill=255,width=max(1,round(W/2)),joint='curve')
   r=W/4
   for x,y in [pts[0],pts[-1]]: dr.ellipse((x-r,y-r,x+r,y+r),fill=255)
   cov=(np.array(im)>0)&m; print(f'{label}:{W:.0f}={cov.sum()/m.sum()*100:.1f}%',end=' ')
  print()

