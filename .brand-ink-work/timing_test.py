import json, math
s=json.load(open(r"C:\Users\CSH\Desktop\1\.brand-ink-work\strokes.json",encoding="utf-8"))
seq=[('0',0),('1',606),('2',1165),('3',1621),('4',1913),('5',2683),('6',3323),('7',3784),('7',4374),('9',4964),('10',5367)]
t=0; prevkey=None
for key,off in seq:
 for j,item in enumerate(s[key]):
  L=sum(math.hypot(item['smooth'][i+1][0]-item['smooth'][i][0],item['smooth'][i+1][1]-item['smooth'][i][1]) for i in range(len(item['smooth'])-1))
  dur=round(max(82,44+L*.24))
  if prevkey is not None:
   t += 24 if j>0 else (110 if key=='5' else 48)
  print(key,j,'len',round(L),'dur',dur,'start',t,'end',t+dur)
  t+=dur;prevkey=key
print('total',t)

