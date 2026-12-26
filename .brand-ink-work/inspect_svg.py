from lxml import etree
r=etree.parse(r"C:\Users\CSH\Desktop\1\wwwroot\images\brand\chris-hopper-logo-on-dark.svg").getroot()
ns={'s':'http://www.w3.org/2000/svg'}
for ch in r:
 print('TAG',etree.QName(ch).localname,dict(ch.attrib) if len(str(ch.attrib))<400 else list(ch.attrib))
 for i,x in enumerate(ch):
  print('  ',i,etree.QName(x).localname,{k:(v[:120]+'…' if len(v)>120 else v) for k,v in x.attrib.items()})
