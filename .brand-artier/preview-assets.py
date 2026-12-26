from PIL import Image, ImageDraw, ImageFont
from pathlib import Path
out=Path(r"C:\Users\CSH\Desktop\1\.brand-artier\out")
rev=Path(r"C:\Users\CSH\Desktop\1\.brand-artier")
def bg(w,h,top,bot):
    im=Image.new("RGBA",(w,h),top); px=im.load()
    a=Image.new("RGB",(1,h));
    for y in range(h):
        t=y/max(1,h-1); a.putpixel((0,y),tuple(int(top[i]*(1-t)+bot[i]*t) for i in range(3)))
    return a.resize((w,h)).convert("RGBA")
im=bg(1500,460,(8,11,25),(16,14,38))
logo=Image.open(out/"chris-hopper-logo-on-dark.png").convert("RGBA").resize((1390,273),Image.Resampling.LANCZOS)
im.alpha_composite(logo,(55,90)); im.convert("RGB").save(rev/"review-logo-dark.png")
im=Image.new("RGBA",(1500,460),"#F1EDE3"); logo=Image.open(out/"chris-hopper-logo-on-light.png").convert("RGBA").resize((1390,273),Image.Resampling.LANCZOS); im.alpha_composite(logo,(55,90)); im.convert("RGB").save(rev/"review-logo-light.png")
# size / small display proof
W,H=1280,480
im=Image.new("RGB",(W,H),"#080B19"); d=ImageDraw.Draw(im); f=ImageFont.truetype(r"C:\Windows\Fonts\segoeui.ttf",18); s=ImageFont.truetype(r"C:\Windows\Fonts\segoeui.ttf",15)
d.text((36,24),"ARTIEREN / THE WILD STROKE  ·  ACTUAL SIZE & SMALL-SIZE CHECK",font=f,fill="#F3C780")
# dark word actual widths at heights 46, 40, 34, 24
x=36
for h in (46,40,34,24):
    a=Image.open(out/"chris-hopper-logo-on-dark.png").convert("RGBA"); w=round(a.width*h/a.height); a=a.resize((w,h),Image.Resampling.LANCZOS); im.paste(a,(x,105),a); x+=w+54
# light paper
paper=Image.new("RGBA",(570,160),"#F1EDE3"); r=Image.open(out/"chris-hopper-logo-on-light.png").convert("RGBA"); h=54; r=r.resize((round(r.width*h/r.height),h),Image.Resampling.LANCZOS); paper.alpha_composite(r,(30,42)); im.paste(paper.convert("RGB"),(36,200))
d.text((36,370),"VECTOR OUTLINES  /  WARM FOIL FLOW  /  BRONZE ON PAPER",font=s,fill="#8C91AF")
# tile sizes sheet right side/next
sheet=Image.new("RGB",(1280,360),"#090C1D"); d=ImageDraw.Draw(sheet)
d.text((36,24),"APP ICON  /  ROUNDED TILE",font=f,fill="#F3C780")
x=36
for n in (180,128,96,64,48,32):
    a=Image.open(out/f"chris-hopper-favicon-{n}.png").convert("RGBA"); sheet.paste(a,(x,95),a); x+=n+20
d.text((36,310),"180 / 128 / 96 / 64 / 48 / 32 px   —   drawn from the actual font outline",font=s,fill="#8C91AF")
sheet.save(rev/"review-icons.png")
# native favicon grid on both surfaces (incl enlarged 32/16)
sh=Image.new("RGB",(1000,440),"#EEE9DE"); dr=ImageDraw.Draw(sh)
for row,(bgc,fg) in enumerate([("#EEE9DE","#22263B"),("#0A0E20","#D4C6AA")]):
    dr.rectangle((0,row*220,1000,row*220+219),fill=bgc)
    x=36
    for n in (96,64,48,32,16):
        a=Image.open(out/f"chris-hopper-favicon-{n}.png").convert("RGBA"); sh.paste(a,(x,row*220+46),a); x+=n+28
    for n,up in ((32,3),(16,5)):
        a=Image.open(out/f"chris-hopper-favicon-{n}.png").convert("RGBA").resize((n*up,n*up),Image.Resampling.NEAREST)
        sh.paste(a,(x,row*220+42),a); x+=n*up+24
sh.save(rev/"review-favicon-sizes.png")
