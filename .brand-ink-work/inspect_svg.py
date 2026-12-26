from lxml import etree
p='Views/Shared/_BrandOverture.cshtml'; txt=open(p,encoding='utf-8').read()
print('size',len(txt),'masks',txt.count('<mask '),'uses',txt.count('<use href'))
import re
for m in re.finditer(r'data-ch-delay="([^"]+)"[^>]*data-ch-duration="([^"]+)"[^>]*data-ch-length="([^"]+)"',txt): print(m.groups())
print('ids',re.findall(r'id="(chIntroInkMask\d+)"',txt)[:25])
# print first outline use/mask context compact
idx=txt.find('chIntroInkMask0'); print(txt[idx-250:idx+350]); idx=txt.rfind('<use href="#chIntroInkMask0"'); print(txt[idx-130:idx+130])
