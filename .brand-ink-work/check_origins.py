from lxml import etree
root=etree.parse("wwwroot/images/brand/chris-hopper-logo-on-dark.svg").getroot(); word=root.find("{http://www.w3.org/2000/svg}g")
src_order=[0,1,2,3,4,6,7,8,9,10,11]; names=['C','h','r','i','s','H','o','p','p','e','r']
CROP={'0':(-8,-806),'1':(597,-876),'2':(1146,-556),'3':(1620,-876),'4':(1874,-524),'5':(2677,-836),'6':(3330,-520),'7':(3720,-556),'9':(4950,-519.57),'10':(5348,-556)}
keymap={0:'0',1:'1',2:'2',3:'3',4:'4',6:'5',7:'6',8:'7',9:'7',10:'9',11:'10'}
for name,idx in zip(names,src_order):
 p=list(word)[idx]; tr=p.get('transform'); key=keymap[idx]
 print(name,idx,tr,'norm',CROP[key])
