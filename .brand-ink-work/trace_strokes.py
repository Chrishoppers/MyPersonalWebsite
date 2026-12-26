"""Trace pen trajectories from the medial axis of the real ArtierEN glyphs."""
from pathlib import Path
import heapq, math, json
import numpy as np
from PIL import Image, ImageDraw, ImageFont
ROOT=Path(__file__).resolve().parent
GL=ROOT/'glyphs'
NAMES=['C','h','r','i','s','H','o','p','p','e','r']
NB=[(dx,dy,math.hypot(dx,dy)) for dy in (-1,0,1) for dx in (-1,0,1) if dx or dy]

def load(j):
    nm=NAMES[j]
    sk=np.array(Image.open(GL/f'{j:02d}-{nm}-skel-raw.png'))>127
    return sk

def shortest(sk, start, goal=None, stopset=None):
    s=set(map(tuple,np.argwhere(sk))) # (y,x)
    sx,sy=start; start=(sy,sx)
    assert start in s,(start,'not skeleton')
    dist={start:0.}; prev={}; pq=[(0.,start)]
    goal=(goal[1],goal[0]) if goal else None
    while pq:
        d,u=heapq.heappop(pq)
        if d>dist.get(u,1e30): continue
        if goal and u==goal: break
        if stopset is not None and u in stopset and u!=start: break
        for dx,dy,w in NB:
            v=(u[0]+dy,u[1]+dx)
            if v not in s: continue
            nd=d+w
            if nd<dist.get(v,1e30):
                dist[v]=nd; prev[v]=u; heapq.heappush(pq,(nd,v))
    if goal:
        if goal not in prev and goal!=start: raise ValueError(f'no path {start}->{goal}')
        end=goal; path=[end]
        while end!=start: end=prev[end]; path.append(end)
        return [(x,y) for y,x in path[::-1]]
    return dist, prev

def smooth(path, r=3, passes=2):
    pts=list(path)
    for _ in range(passes):
        out=[]
        for i in range(len(pts)):
            if i==0 or i==len(pts)-1: out.append(pts[i]); continue
            a=max(0,i-r); b=min(len(pts),i+r+1)
            # gaussian weights to soften pixel stair-steps while preserving length
            mid=(a+b-1)/2; sig=max(1,(b-a)/4.5)
            ws=[math.exp(-.5*((j-mid)/sig)**2) for j in range(a,b)]
            out.append((sum(pts[j][0]*ws[j-a] for j in range(a,b))/sum(ws),sum(pts[j][1]*ws[j-a] for j in range(a,b))/sum(ws)))
        pts=out
    return pts

def rdp(pts, eps=.7):
    if len(pts)<3: return pts
    a,b=pts[0],pts[-1]; dx=b[0]-a[0]; dy=b[1]-a[1]; den=math.hypot(dx,dy)
    if den==0: return [a,b]
    idx=-1; mx=0
    for i,p in enumerate(pts[1:-1],1):
        d=abs(dy*p[0]-dx*p[1]+b[0]*a[1]-b[1]*a[0])/den
        if d>mx: mx=d; idx=i
    if mx>eps:
        left=rdp(pts[:idx+1],eps); right=rdp(pts[idx:],eps); return left[:-1]+right
    return [a,b]

def chamfer(mask):
    h,w=mask.shape; d=np.where(mask,1e9,0.).astype(np.float32); rt=math.sqrt(2)
    for y in range(h):
        for x in range(w):
            if d[y,x]==0: continue
            v=d[y,x]
            if y>0: v=min(v,d[y-1,x]+1)
            if x>0: v=min(v,d[y,x-1]+1)
            if x>0 and y>0: v=min(v,d[y-1,x-1]+rt)
            if x+1<w and y>0: v=min(v,d[y-1,x+1]+rt)
            d[y,x]=v
    for y in range(h-1,-1,-1):
        for x in range(w-1,-1,-1):
            if d[y,x]==0: continue
            v=d[y,x]
            if y+1<h: v=min(v,d[y+1,x]+1)
            if x+1<w: v=min(v,d[y,x+1]+1)
            if x+1<w and y+1<h: v=min(v,d[y+1,x+1]+rt)
            if x>0 and y+1<h: v=min(v,d[y+1,x-1]+rt)
            d[y,x]=v
    return d

def nearest(sk,p):
    pts=np.argwhere(sk); arr=np.stack([pts[:,1],pts[:,0]],axis=1)
    k=np.argmin((arr[:,0]-p[0])**2+(arr[:,1]-p[1])**2)
    return (int(arr[k,0]),int(arr[k,1]))

def pathdict(path):
    return {p:i for i,p in enumerate(path)}

def branch(sk, stem, tip):
    """Shortest arm from a tip to the stem; trim at meeting point."""
    stemset=set((y,x) for x,y in stem)
    dist,prev=shortest(sk,tip,stopset=stemset)
    end=min(stemset,key=lambda u:dist.get(u,1e30)); path=[end]
    while path[-1]!=(tip[1],tip[0]): path.append(prev[path[-1]])
    return [(x,y) for y,x in path]

def closest_pair(a,b):
    return min(((i,j,math.hypot(p[0]-q[0],p[1]-q[1])) for i,p in enumerate(a) for j,q in enumerate(b)),key=lambda t:t[2])

if __name__=='__main__':
    out={}
    for j,nm in enumerate(NAMES):
        sk=load(j); m=(np.array(Image.open(GL/f'{j:02d}-{nm}-mask.png').convert('L').resize((sk.shape[1],sk.shape[0]),Image.Resampling.LANCZOS))>110)
        dist=chamfer(m)
        strokes=[]
        if j==0:
            strokes=[shortest(sk,(250,16),(258,287))]
        elif j==1:
            stem=shortest(sk,(99,14),(69,447)); arm=branch(sk,stem,(289,372)); strokes=[stem,arm]
        elif j in (2,10):
            stem=shortest(sk,(66,22),(70,297)); arm=branch(sk,stem,(193,80)); strokes=[stem,arm]
        elif j==3:
            strokes=[shortest(sk,(59,176),(150,373)),shortest(sk,(93,14),(141,128))]
        elif j==4:
            strokes=[shortest(sk,(192,12),(34,153))]
        elif j==5:
            a=shortest(sk,(92,16),(72,435)); b=shortest(sk,(276,10),(254,417)); c0,c1,_=closest_pair(a,b)
            # crossbar follows skeleton between the nearest mid-stem pixels
            cross=shortest(sk,a[c0],b[c1])
            strokes=[a,b,cross]
        elif j==6:
            pass
        elif j==7:
            pass
        elif j==9:
            pass
        if strokes:
            print('\n',j,nm)
            arr=[]
            for k,p in enumerate(strokes):
                sm=smooth(p,3,2); simp=rdp(sm,.65)
                widths=[2*float(dist[min(sk.shape[0]-1,max(0,int(round(y)))),min(sk.shape[1]-1,max(0,int(round(x))))])*2 for x,y in p] # native diameter
                print(' stroke',k,'len',round(sum(math.hypot(p[i+1][0]-p[i][0],p[i+1][1]-p[i][1]) for i in range(len(p)-1))),'start',p[0],'end',p[-1],'pts',len(p),'simp',len(simp),'radius half px range',round(min(widths)/4,1),round(max(widths)/4,1),'start/mid/end diam native',round(widths[0],1),round(widths[len(widths)//2],1),round(widths[-1],1))
                arr.append(dict(raw=p,smooth=sm,simple=simp,widthNative=widths))
            out[str(j)]=arr
            # diagnostic on upscaled glyph mask
            im=Image.fromarray((m*255).astype(np.uint8)).convert('RGB').resize((sk.shape[1]*2,sk.shape[0]*2),Image.Resampling.NEAREST)
            dr=ImageDraw.Draw(im); cols=['#ff4863','#37d9a0','#ffbf4a']
            for k,item in enumerate(arr):
                pts=[(x*2,y*2) for x,y in item['smooth']]; dr.line(pts,fill=cols[k],width=3)
                x,y=pts[0]; dr.ellipse((x-9,y-9,x+9,y+9),fill='#ffffff'); dr.text((x+10,y-8),f'{k+1}',fill='#ffffff',font=ImageFont.truetype(r'C:\Windows\Fonts\segoeui.ttf',22))
            im.save(GL/f'{j:02d}-{nm}-route.png')
    (ROOT/'traced-prelim.json').write_text(json.dumps(out),encoding='utf-8')
