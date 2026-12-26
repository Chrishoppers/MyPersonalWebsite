from PIL import Image
from pathlib import Path
p=Path(r"C:\Users\CSH\Desktop\1\.brand-ink-work")
orig=Image.open(r"C:\Users\CSH\Desktop\1\wwwroot\images\brand\chris-hopper-wordmark-on-dark.png").convert("RGBA")
bg=Image.new("RGBA",(750,170),(11,40,79,255)); o=orig.resize((700,round(orig.height*700/orig.width)),Image.Resampling.LANCZOS); bg.alpha_composite(o,(24,22));
# our screen art approx x292..1110 y342..477 => crop same aspect 818x135
f=Image.open(p/"freeze-done.png").convert("RGB").crop((279,320,1125,500))
a=Image.new("RGB",(850,400),(11,25,45)); a.paste(bg.convert("RGB"),(50,5)); a.paste(f,(12,215)); a.save(p/"compare-complete-original.png")
