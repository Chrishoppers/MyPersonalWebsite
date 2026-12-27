# -*- coding: utf-8 -*-
"""Static sanity checks for the PACKFLOW entry edits (no build, read-only)."""
import io, re, sys
from html.parser import HTMLParser

ROOT = r'C:\Users\CSH\Desktop\1'
VIEW = ROOT + r'\Views\Game\Index.cshtml'
HOME = ROOT + r'\Views\Home\Index.cshtml'
CSS = ROOT + r'\wwwroot\css\pages.css'

view = io.open(VIEW, encoding='utf-8').read()
home = io.open(HOME, encoding='utf-8').read()
css = io.open(CSS, encoding='utf-8').read()

ok = True
def check(name, cond, extra=''):
    global ok
    if not cond:
        ok = False
    print(('PASS ' if cond else 'FAIL ') + name + ((' | ' + str(extra)) if extra else ''))

# ---------- Game view: tag counting (ignore Razor blocks/comments) ----------
v = re.sub(r'@\*.*?\*@', '', view, flags=re.S)
v = re.sub(r'@\{.*?\n\}', '', v, flags=re.S)   # top code block
# strip Razor control statements and expressions for counting
v_plain = v
for tag in ['a', 'div', 'span', 'section', 'h1', 'h3', 'p', 'i', 'strong', 'small', 'em', 'br']:
    opens = len(re.findall(r'<' + tag + r'(?=[\s>])', v_plain))
    closes = len(re.findall(r'</' + tag + r'>', v_plain))
    if tag == 'br':
        opens = len(re.findall(r'<br\s*/?>', v_plain))
        closes = opens
    check(f'Game view <{tag}> balance', opens == closes, f'{opens} open / {closes} close')

check('Game view has exactly one /PackSort link', len(re.findall(r'href="/PackSort"', view)) == 1)
check('Game view aria-label present', 'aria-label="智能包装分拣模拟 AURORA PACKFLOW，已上线，开始分拣"' in view)
check('Game view old numbering i + 1 removed', '(i + 1).ToString' not in view and '(i + 2).ToString("D2")' in view)
check('Game view count uses games.Length + 1', '<strong>@(games.Length + 1)</strong> 款已上线' in view)
check('Game view original 14 game entries untouched', len(re.findall(r'new \{ Href = ', view)) == 14)
check('Game view covers use existing product images', 'products/earbuds.jpg' in view and 'products/speaker.jpg' in view and view.count('/pack-sort/images/products/') == 2)

# Every anchor in the view: check the added block anchors via HTMLParser after masking Razor.
masked = re.sub(r'@\*.*?\*@', '', view, flags=re.S)
masked = masked[:masked.index('<section')] + masked[masked.index('<section'):] if '<section' in masked else masked
# keep a crude parse: strip @for/foreach headers & braces and replace @expr / @if etc.
masked = re.sub(r'@\{.*?\n\}', '', masked, flags=re.S)
masked = re.sub(r'@(?:for|foreach)\s*\(.*?\)\s*\{', '', masked)
masked = re.sub(r'^\s*\}\s*$', '', masked, flags=re.M)
masked = re.sub(r'@[A-Za-z_][\w.]*(?:\([^)]*\))?', 'X', masked)
masked = masked.replace('@', '')

VOID = {'img', 'br', 'hr', 'meta', 'link', 'input'}
class Nest(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True); self.stack = []; self.errors = []
    def handle_starttag(self, tag, attrs):
        if tag not in VOID:
            self.stack.append((tag, self.getpos()))
    def handle_startendtag(self, tag, attrs):
        pass
    def handle_endtag(self, tag):
        if tag in VOID:
            return
        if not self.stack:
            self.errors.append(f'unexpected </{tag}> at {self.getpos()}'); return
        top, pos = self.stack.pop()
        if top != tag:
            self.errors.append(f'mismatch: <{top}> at {pos} closed by </{tag}> at {self.getpos()}')
p = Nest(); p.feed(masked)
check('Game view nested-tag structure (masked Razor)', not p.errors and not p.stack, (p.errors[:5], [s[0] for s in p.stack][:10]))

# ---------- Home view ----------
h = re.sub(r'@\*.*?\*@', '', home, flags=re.S)
start = h.index('<div class="eui-portals">')
end = h.index('</div>', h.index('认识我', start))  # not used; parse the whole section below
sec_start = h.index('<section class="eui-section eui-worlds"')
sec_end = h.index('</section>', h.index('eui-portals', sec_start)) + len('</section>')
sec = h[sec_start:sec_end]
p2 = Nest(); p2.feed(sec)
check('Home worlds section nested-tag structure', not p2.errors and not p2.stack, (p2.errors[:5], [s[0] for s in p2.stack][:10]))
check('Home game portal has new chips', '<div class="eui-portal__chips"><span>智能包装分拣 · 新上线</span><span>双端扫码互动</span></div>' in sec)
check('Home game portal link still /Game', '<a href="/Game" class="eui-portal eui-portal--game" data-reveal>' in sec)
check('Home portal count still 4', sec.count('<a href=') == 4 and sec.count('eui-portal__cta') == 4)
check('Home description mentions new game once', sec.count('智能包装分拣') == 2)  # desc + chip

# ---------- CSS ----------
check('pages.css brace balance', css.count('{') == css.count('}'), f'{css.count("{")} / {css.count("}")}')
check('pages.css PACKFLOW section present', '.eui-game-tile--featured' in css and '.ps-cover' in css and '.ps-tile__cta' in css)
check('pages.css original game tile base untouched', '.eui-game-tile {' in css and 'min-height: 238px;' in css)
check('pages.css no unclosed comment', css.count('/*') == css.count('*/'))
# selectors used in the new markup exist in CSS
for cls in ['eui-game-tile--featured', 'eui-game-tile--packflow', 'ps-cover__glow', 'ps-cover__ring', 'ps-cover__parcel--back',
            'ps-cover__parcel--front', 'ps-cover__sku', 'ps-cover__scanline', 'ps-cover__waybill', 'ps-cover__waybill-brand',
            'ps-cover__barcode', 'ps-cover__waybill-code', 'ps-cover__scan', 'ps-cover__mark', 'ps-tile__top', 'ps-tile__icon',
            'ps-tile__brand-en', 'ps-tile__brand-cn', 'ps-brand-long', 'ps-brand-short', 'ps-tile__status', 'ps-tile__title',
            'ps-tile__desc', 'ps-tile__foot', 'ps-tile__cta']:
    check(f'CSS defines .{cls}', ('.' + cls) in css)

print('\nRESULT:', 'ALL PASS' if ok else 'FAILURES PRESENT')
sys.exit(0 if ok else 1)
