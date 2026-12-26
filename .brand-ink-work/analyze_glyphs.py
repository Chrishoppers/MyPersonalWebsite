from pathlib import Path
import re, math
import numpy as np
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent
svg = (ROOT.parent / 'wwwroot/images/brand/chris-hopper-logo-on-dark.svg').read_text(encoding='utf-8')
group = svg.split('<g fill="url(#wild-blue)"')[1].split('</g>')[0]
items = re.findall(r'<path d="([^"]*)" transform="translate\(([\d.\-]+) ([\d.\-]+)\)"\s*/>', group)
print('items', len(items), [math.floor(float(tx)) for d,tx,ty in items])

def parse_d(d):
    tokens = re.findall(r'[MLQZmlqz]|-?\d*\.?\d+(?:e[-+]?\d+)?', d)
    i=0; cmd=None; pos=(0,0); start=(0,0); subs=[]; pts=[]
    def finish():
        nonlocal pts
        if pts: subs.append(pts); pts=[]
    def take(n):
        nonlocal i
        a=[float(x) for x in tokens[i:i+n]]; i+=n; return a
    while i < len(tokens):
        if tokens[i].isalpha(): cmd=tokens[i].upper(); i+=1
        if cmd=='M':
            finish(); x,y=take(2); pos=(x,y); start=pos; pts=[pos]; cmd='L'
        elif cmd=='L':
            p=tuple(take(2)); pts.append(p); pos=p
        elif cmd=='Q':
            cx,cy,x,y=take(4); p0=pos
            for k in range(1,13):
                t=k/12; a=(1-t)**2; b=2*(1-t)*t; c=t*t
                pts.append((a*p0[0]+b*cx+c*x,a*p0[1]+b*cy+c*y))
            pos=(x,y)
        elif cmd=='Z':
            pts.append(start); finish(); pos=start
        else: raise ValueError(cmd)
    finish(); return subs

names=['C','h','r','i','s','H','o','p','p','e','r']
glyphs=[]
source_order=[0,1,2,3,4,6,7,8,9,10,11] # omit the blank spacer path
for idx,name in enumerate(names):
    d,tx,ty=items[source_order[idx]]
    tx=float(tx); ty=float(ty)
    assert abs(ty)<.001
    subs=parse_d(d)
    # local pixel coordinates: place at native scale in its own bitmap
    allpts=[(x+tx,-y) for sub in subs for x,y in sub]
    minx=min(p[0] for p in allpts); maxx=max(p[0] for p in allpts)
    miny=min(p[1] for p in allpts); maxy=max(p[1] for p in allpts)
    pad=12
    ox=minx-pad; oy=miny-pad
    w=int(math.ceil(maxx-ox+pad)); h=int(math.ceil(maxy-oy+pad))
    mask=Image.new('1',(w,h),0)
    for sub in subs:
        layer=Image.new('1',(w,h),0); dr=ImageDraw.Draw(layer)
        dr.polygon([(x+tx-ox,-y-oy) for x,y in sub],fill=1)
        mask=Image.fromarray(np.logical_xor(np.array(mask,dtype=bool),np.array(layer,dtype=bool)))
    glyphs.append(dict(name=name,tx=tx,d=d,subs=subs,mask=mask,ox=ox,oy=oy,w=w,h=h))

# Save native template masks for extraction
(ROOT/'glyphs').mkdir(exist_ok=True)
for j,g in enumerate(glyphs):
    g['mask'].save(ROOT/'glyphs'/f'{j:02d}-{g["name"]}-mask.png')
    print(j,g['name'],'size',g['w'],g['h'],'position',g['ox'],g['oy'],'subpaths',[len(s) for s in g['subs']])

# Zhang-Suen thinning for 8-connected centerlines.
def thin(mask):
    a=np.array(mask,dtype=np.uint8)
    changed=True; loop=0
    while changed and loop<1000:
        changed=False; loop+=1
        for step in (0,1):
            p=a
            p2=p[:-2,1:-1]; p3=p[:-2,2:]; p4=p[1:-1,2:]; p5=p[2:,2:]; p6=p[2:,1:-1]; p7=p[2:,:-2]; p8=p[1:-1,:-2]; p9=p[:-2,:-2]
            B=p2+p3+p4+p5+p6+p7+p8+p9
            A=((p2==0)&(p3==1)).astype(np.uint8)+((p3==0)&(p4==1))+((p4==0)&(p5==1))+((p5==0)&(p6==1))+((p6==0)&(p7==1))+((p7==0)&(p8==1))+((p8==0)&(p9==1))+((p9==0)&(p2==1))
            c=p[1:-1,1:-1]
            if step==0: m=(p2*p4*p6==0)&(p4*p6*p8==0)
            else: m=(p2*p4*p8==0)&(p2*p6*p8==0)
            remove=c&(B>=2)&(B<=6)&(A==1)&m
            if remove.any():
                c[np.asarray(remove,dtype=bool)]=0; changed=True
    return a

def neighbors_count(sk):
    s=sk.astype(np.uint8)
    return sum(np.roll(np.roll(s,dy,0),dx,1) for dy in (-1,0,1) for dx in (-1,0,1) if (dy,dx)!=(0,0))

def colorize_thin(sk,mask):
    out=np.zeros((*sk.shape,3),np.uint8); out[:]=(12,16,34); out[mask.astype(bool)]=(46,72,118); out[sk.astype(bool)]=(255,225,160)
    img=Image.fromarray(out)
    # dilate skeleton for visible diagnostic only
    arr=np.array(img); s=sk.astype(bool); dil=s.copy()
    for dy in (-1,0,1):
        for dx in (-1,0,1): dil|=np.roll(np.roll(s,dy,0),dx,1)
    arr[dil]=(255,226,160); arr[s]=(255,255,255)
    return Image.fromarray(arr)

if __name__=='__main__':
    import sys
    if '--thin' in sys.argv:
        for j,g in enumerate(glyphs):
            # Downsample by integer block max to retain connectivity, scale 0.55
            scale=.5
            im=g['mask'].convert('L').resize((round(g['w']*scale),round(g['h']*scale)),Image.Resampling.LANCZOS)
            m=np.array(im)>110
            sk=thin(m)
            g['skeleton']=sk
            out=colorize_thin(sk,m).resize((g['w'],g['h']),Image.Resampling.NEAREST)
            out.save(ROOT/'glyphs'/f'{j:02d}-{g["name"]}-skeleton.png')
            Image.fromarray((sk*255).astype(np.uint8)).save(ROOT/'glyphs'/f'{j:02d}-{g["name"]}-skel-raw.png')
            print('thin',j,g['name'],'skeleton pixels',int(sk.sum()))
