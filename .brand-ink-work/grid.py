from PIL import Image,ImageDraw,ImageFont
from pathlib import Path
p=Path(r"C:\Users\CSH\Desktop\1\.brand-ink-work\glyphs")
font=ImageFont.truetype(r"C:\Windows\Fonts\segoeui.ttf",16)
for j,nm in [(6,"o"),(7,"p"),(9,"e")]:
 im=Image.open(p/f"{j:02d}-{nm}-skel-raw.png").convert("L"); w,h=im.size; S=2
 out=Image.new("RGB",(w*S,h*S),(9,14,30)); d=ImageDraw.Draw(out)
 for x in range(0,w,25):
  d.line((x*S,0,x*S,h*S),fill=(24,39,70),width=1); d.text((x*S+2,2),str(x),font=font,fill=(115,153,206))
 for y in range(0,h,25):
  d.line((0,y*S,w*S,y*S),fill=(24,39,70),width=1); d.text((2,y*S+2),str(y),font=font,fill=(115,153,206))
 pix=out.load()
 for y in range(h):
  for x in range(w):
   if im.getpixel((x,y))>127:
    d.ellipse((x*S-2,y*S-2,x*S+2,y*S+2),fill=(255,225,160))
 out.save(p/f"{j:02d}-{nm}-grid.png")
