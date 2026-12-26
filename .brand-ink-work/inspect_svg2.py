txt=open('Views/Shared/_BrandOverture.cshtml',encoding='utf-8').read()
a=txt.find('<mask id="chIntroInkMask0"'); b=txt.find('<mask id="chIntroInkMask1"'); print(txt[a:a+600]); print('---TAIL OF MASK0---'); print(txt[b-1200:b]); print('---AFTER LAST MASK---'); b=txt.rfind('</mask>'); print(txt[b:b+2600])
