"""Author the 21 visible pen strokes of the ArtierEN wordmark.

Each stroke follows the medial axis of the real glyph outline. Coordinates are
native SVG art units; widths are measured from the outline's local radius.
"""
from trace_strokes import *
import math, json

OUT = ROOT / "strokes.json"
NAMES = ['C','h','r','i','s','H','o','p','p','e','r']

def circle_order(sk, start_angle=None, clockwise=False):
    """Order a simple skeleton cycle around its centroid (o)."""
    raw = [(int(x), int(y)) for y, x in np.argwhere(sk)]
    cx = sum(p[0] for p in raw) / len(raw); cy = sum(p[1] for p in raw) / len(raw)
    raw.sort(key=lambda p: math.atan2(p[1]-cy, p[0]-cx))
    if start_angle is not None:
        k = min(range(len(raw)), key=lambda i: abs(math.atan2(math.sin(math.atan2(raw[i][1]-cy, raw[i][0]-cx)-start_angle), math.cos(math.atan2(raw[i][1]-cy, raw[i][0]-cx)-start_angle))))
        raw = raw[k:] + raw[:k]
    if not clockwise:
        raw = [raw[0]] + raw[1:][::-1]
    # The medial skeleton pixel is the centre of a pixel: +.5 makes the axis centred.
    pts = [(float(x)+.5, float(y)+.5) for x, y in raw]
    # Round bowls close back to their starting point. A round pen cap hides the seam.
    return pts if clockwise else pts + [pts[0]]

def e_strokes(sk):
    # Upper loop: all pixels above the junction, excluding two pixels that descend into the tail.
    loop_raw = [(int(x)+.5, int(y)+.5) for y, x in np.argwhere(sk) if y <= 160 and not (y == 160 and x in (55,56))]
    cx = sum(p[0] for p in loop_raw) / len(loop_raw); cy = sum(p[1] for p in loop_raw) / len(loop_raw)
    # Start at the lower-left junction and travel up the outside, across the top, down the right, back to the junction.
    loop_raw.sort(key=lambda p: math.atan2(p[1]-cy, p[0]-cx))
    k = min(range(len(loop_raw)), key=lambda i: math.hypot(loop_raw[i][0]-59.5, loop_raw[i][1]-160.5))
    loop = loop_raw[k:] + loop_raw[:k]
    tail = shortest(sk, (56,160), (205,208))
    tail = [(x+.5,y+.5) for x,y in tail]
    # One continuous cursive e: round the loop, then let the stroke fall into the tail.
    return [loop + tail]

d = {}
for j,nm in enumerate(NAMES):
    if j==8: continue
    sk = load(j)
    m = (np.array(Image.open(GL/f'{j:02d}-{nm}-mask.png').convert('L').resize((sk.shape[1],sk.shape[0]),Image.Resampling.LANCZOS))>110)
    dist = chamfer(m)
    if j==0:
        strokes=[shortest(sk,(250,16),(258,287))]
    elif j==1:
        stem=shortest(sk,(99,14),(69,447)); strokes=[stem,branch(sk,stem,(289,372))]
    elif j in (2,10):
        stem=shortest(sk,(66,22),(70,297)); strokes=[stem,branch(sk,stem,(193,80))]
    elif j==3:
        strokes=[shortest(sk,(59,176),(150,373)),shortest(sk,(93,14),(141,128))]
    elif j==4:
        strokes=[shortest(sk,(192,12),(34,153))]
    elif j==5:
        a=shortest(sk,(92,16),(72,435)); b=shortest(sk,(276,10),(254,417)); c0,c1,_=closest_pair(a,b)
        strokes=[a,b,shortest(sk,a[c0],b[c1])]
    elif j==6:
        strokes=[circle_order(sk, start_angle=-math.pi/2, clockwise=False)]
    elif j==7:
        # p: downstroke; arched bowl travelling clockwise and returning inside; finishing flick.
        stem=shortest(sk,(92,20),(70,424))
        bowl=branch(sk,stem,(155,298))
        flick=branch(sk,bowl,(345,195))
        strokes=[stem,bowl,flick]
    elif j==9:
        strokes=e_strokes(sk)
    arr=[]
    ox,oy=([0,0] if j==10 else [0,0])
    for k,raw in enumerate(strokes):
        sm=smooth(raw,3,2)
        simp=(rdp(sm[:-1],.68)+[sm[0]]) if sm[0]==sm[-1] else rdp(sm,.68)
        # Native radius = 2 * half-res pixel distance. Widths included +2px safeguard for pixel rounding.
        radii=[2*float(dist[min(sk.shape[0]-1,max(0,int(round(y)))),min(sk.shape[1]-1,max(0,int(round(x))))])*2 for x,y in raw]
        widths=[2*r for r in radii]
        item=dict(id=k, raw=raw, smooth=sm, points=[[round(float(x),2),round(float(y),2)] for x,y in simp],
                  widths=[round(float(w),2) for w in widths], maxWidth=max(widths))
        arr.append(item)
        print(f'{j:02d} {nm} stroke{k}: len={sum(math.hypot(raw[i+1][0]-raw[i][0],raw[i+1][1]-raw[i][1]) for i in range(len(raw)-1)):.0f} points={len(simp)} diam min/med/max={min(widths):.1f}/{sorted(widths)[len(widths)//2]:.1f}/{max(widths):.1f}')
    d[str(j)]=arr
    # colour diagnostic
    im=Image.fromarray((m*255).astype(np.uint8)).convert('RGB').resize((sk.shape[1]*2,sk.shape[0]*2),Image.Resampling.NEAREST)
    dr=ImageDraw.Draw(im); cols=['#ff4863','#37d9a0','#ffbf4a','#63a4ff']
    for k,item in enumerate(arr):
        pts=[(x*2,y*2) for x,y in item['smooth']]; dr.line(pts,fill=cols[k%4],width=3)
        x,y=pts[0]; dr.ellipse((x-9,y-9,x+9,y+9),fill='#ffffff'); dr.text((x+10,y-8),f'{k+1}',fill='#ffffff',font=ImageFont.truetype(r'C:\Windows\Fonts\segoeui.ttf',22))
    im.save(GL/f'{j:02d}-{nm}-new-route.png')
OUT.write_text(json.dumps(d),encoding='utf-8')
print('wrote',OUT,'total strokes',sum(len(v) for v in d.values()))
