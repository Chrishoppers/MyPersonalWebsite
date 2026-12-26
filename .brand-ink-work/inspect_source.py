import re
s=open(r"C:\Users\CSH\Desktop\1\wwwroot\images\brand\chris-hopper-logo-on-dark.svg",encoding="utf-8").read()
for i,m in enumerate(re.finditer(r'<path\b[^>]*?d="([^"]+)"[^>]*?(?:transform="([^"]+)")?[^>]*/>',s)):
    d=m.group(1)
    print(i, d[:55], m.group(2))
