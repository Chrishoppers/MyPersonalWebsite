import urllib.request, re, html

req = urllib.request.Request("https://chris-hopper.org/Mbti/Spectrum", headers={"User-Agent": "Mozilla/5.0"})
s = urllib.request.urlopen(req, timeout=30).read().decode("utf-8", "replace")
print("len", len(s))
for pat in [r'<div class="e-wall-card__name">(.*?)</div>', r'<span class="e-wall-card__type">(.*?)</span>', r'<h3 class="e-wall-card__title">(.*?)</h3>', r'<span class="e-wall-card__seal">(.*?)</span>']:
    vals = [html.unescape(re.sub("<.*?>", "", v)).strip() for v in re.findall(pat, s, re.S)]
    print(pat[:45], vals[:40])
m = re.search(r'正在显示[^<]{0,60}', s)
print(m.group(0) if m else "no showing")
for m in re.findall(r'<div class="e-spectrum-stat[^>]*>.*?</div>', s, re.S)[:8]:
    print("STAT", html.unescape(re.sub(r"\s+", " ", re.sub("<.*?>", " ", m))).strip()[:160])
# count data-user attributes / cards
print("cards", len(re.findall(r'class="e-wall-card(?: |")', s)))
for m in re.findall(r'data-[a-z-]+="[^"]{1,80}"', s)[:30]:
    if 'user' in m or 'mbti' in m:
        print("ATTR", m)
