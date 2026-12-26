from PIL import Image
import numpy as np
a=np.array(Image.open(r"C:\Users\CSH\Desktop\1\.brand-ink-work\glyphs\09-e-skel-raw.png"))>127
for y in range(142,170):
 xs=np.where(a[y])[0]; runs=[]; st=pr=xs[0]
 for x in xs[1:]:
  if x>pr+1:runs.append((int(st),int(pr)));st=x
  pr=x
 runs.append((int(st),int(pr)));print(y,runs)
