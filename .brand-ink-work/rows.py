from PIL import Image
import numpy as np
for j,n in [(6,"o"),(9,"e")]:
 a=np.array(Image.open(rf"C:\Users\CSH\Desktop\1\.brand-ink-work\glyphs\{j:02d}-{n}-skel-raw.png"))>127
 print(n,a.shape)
 ys=np.where(a.any(axis=1))[0]
 for y in ys[::max(1,len(ys)//25)]:
  xs=np.where(a[y])[0]; runs=[]; st=pr=xs[0]
  for x in xs[1:]:
   if x>pr+1:runs.append((int(st),int(pr)));st=x
   pr=x
  runs.append((int(st),int(pr)))
  print(y,runs)
