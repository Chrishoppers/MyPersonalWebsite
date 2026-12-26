from lxml import etree
root=etree.parse("wwwroot/images/brand/chris-hopper-logo-on-dark.svg").getroot()
word=root.find("{http://www.w3.org/2000/svg}g")
for i,p in enumerate(list(word)):
 print(i,repr(p.get("d","")[:75]),p.get("transform"),len(list(p)))
