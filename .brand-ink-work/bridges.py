from pathlib import Path
from PIL import Image
import numpy as np, sys
sys.path.insert(0,r"C:\Users\CSH\Desktop\1\.brand-ink-work")
from trace_strokes import load, NB
for j in [6,9]:
 sk=load(j); pts=[tuple(p) for p in np.argwhere(sk)]; S=set(pts); adj={u:[] for u in pts}
 for y,x in pts:
  for dx,dy,w in NB:
   v=(y+dy,x+dx)
   if v in S: adj[(y,x)].append(v)
 tin={}; low={}; bridges=set(); timer=[0]
 def dfs(v,p=None):
  tin[v]=low[v]=timer[0];timer[0]+=1
  for to in adj[v]:
   if to==p: continue
   if to in tin: low[v]=min(low[v],tin[to])
   else:
    dfs(to,v);low[v]=min(low[v],low[to]);
    if low[to]>tin[v]: bridges.add((v,to)); bridges.add((to,v))
 import sys
 sys.setrecursionlimit(10000)
 dfs(pts[0])
 bnodes=[p for p in pts if any((p,n) in bridges for n in adj[p])]
 print(j,"bounds x",min(x for y,x in pts),max(x for y,x in pts),"y",min(y for y,x in pts),max(y for y,x in pts),"n",len(pts),"bridge edges",len(bridges)//2,"bnodes",[(x,y) for y,x in sorted(bnodes)])
 # print chains of bridge-only neighbor structure
 for u in sorted(bnodes):
  print("  ", (u[1],u[0]), "->bridge neighbors",[(v[1],v[0]) for v in adj[u] if (u,v) in bridges],"nonbridge deg",sum((u,v) not in bridges for v in adj[u]))
