# -*- coding: utf-8 -*-
"""Render a static, full 15-card preview of Views/Game/Index.cshtml (no Razor engine needed)
so the real markup + real CSS can be inspected in a headless browser without building the app."""
import io, re

ROOT = r'C:\Users\CSH\Desktop\1'
D = r'C:\Users\CSH\AppData\Local\Temp\packflow-entry-preview'
view = io.open(ROOT + r'\Views\Game\Index.cshtml', encoding='utf-8').read()

# --- parse the 14 data entries from the real view ---
entries = re.findall(
    r'new \{ Href = "([^"]+)", Title = "([^"]+)", Icon = "([^"]+)", Tone = "([^"]+)", Status = "([^"]+)", Desc = "([^"]+)", Tags = new\[\] \{ ([^}]+) \} \}',
    view)
assert len(entries) == 14, len(entries)

# --- featured card block: copy verbatim from the real view ---
m = re.search(r'@\* AURORA PACKFLOW.*?\*@\s*(<a href="/PackSort".*?</a>)\s*@for', view, flags=re.S)
assert m, 'featured block not found'
featured = m.group(1)
featured = featured.replace('src="/pack-sort/', 'src="file:///C:/Users/CSH/Desktop/1/wwwroot/pack-sort/')

# --- masthead: copy verbatim from the real view ---
mm = re.search(r'<section class="eui-masthead".*?</section>', view, flags=re.S)
assert mm
masthead = mm.group(0)

# --- normal cards, same template as the @for loop in the view ---
def card(i, e):
    href, title, icon, tone, status, desc, tags = e
    tag_html = ''.join('<span>%s</span>' % t.strip() for t in tags.split(','))
    return (f'<a href="{href}" class="eui-game-tile eui-game-tile--{tone}">\n'
            f'    <div class="eui-game-tile__top">\n'
            f'        <span class="eui-game-tile__icon"><i class="bi {icon}"></i></span>\n'
            f'        <span class="eui-game-tile__status">{status}</span>\n'
            f'        <span class="eui-game-tile__no">{i + 2:02d}</span>\n'
            f'    </div>\n'
            f'    <h3>{title}</h3>\n'
            f'    <p>{desc}</p>\n'
            f'    <div class="eui-game-tile__foot">\n'
            f'        <div class="eui-game-tile__tags">{tag_html}</div>\n'
            f'        <span class="eui-game-tile__go" aria-hidden="true"><i class="bi bi-arrow-up-right"></i></span>\n'
            f'    </div>\n'
            f'</a>')

cards = '\n'.join(card(i, e) for i, e in enumerate(entries))
total = len(entries) + 1

html = f'''<!DOCTYPE html>
<html lang="zh-CN">
<head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>游戏星港 · 全量预览（{total} 款）</title>
    <link href="https://fonts.googleapis.com/css2?family=Noto+Serif+SC:wght@400;500;600;700;900&family=Noto+Sans+SC:wght@300;400;500;600;700&family=Manrope:wght@400;500;600;700;800&display=swap" rel="stylesheet">
    <link rel="stylesheet" href="file:///C:/Users/CSH/Desktop/1/wwwroot/pack-sort/vendor/bootstrap-icons/bootstrap-icons.min.css" />
    <link rel="stylesheet" href="file:///C:/Users/CSH/Desktop/1/wwwroot/lib/bootstrap/dist/css/bootstrap.css" />
    <link rel="stylesheet" href="file:///C:/Users/CSH/Desktop/1/wwwroot/css/site.css" />
    <link rel="stylesheet" href="file:///C:/Users/CSH/Desktop/1/wwwroot/css/unified.css" />
    <link rel="stylesheet" href="file:///C:/Users/CSH/Desktop/1/wwwroot/css/pages.css" />
    <link rel="stylesheet" href="file:///C:/Users/CSH/Desktop/1/wwwroot/css/legacy-polish.css" />
    <link rel="stylesheet" href="file:///C:/Users/CSH/Desktop/1/wwwroot/css/feature-notify.css" />
    <link rel="stylesheet" href="file:///C:/Users/CSH/Desktop/1/wwwroot/css/brand.css" />
    <link rel="stylesheet" href="file:///C:/Users/CSH/Desktop/1/wwwroot/css/page-motion.css" />
    <style>body {{ padding-top: 0 !important; }} .preview-tag {{ position: fixed; right: 12px; bottom: 10px; z-index: 999; padding: 4px 10px; border-radius: 99px; background: rgba(0,0,0,.65); color: #9aa; font: 11px/1.6 Consolas, monospace; }}</style>
</head>
<body class="eui-body" data-eui-page="/game">
<main class="eui-main" id="mainContent">
{masthead}

<div class="eui-page eui-game-page">
    <div class="eui-game-bar">
        <h2>全部游戏 <span style="color:var(--eui-dim);font-family:var(--eui-mono);font-size:.65rem;letter-spacing:.08em;">/ THE ARCADE</span></h2>
        <div class="eui-game-bar__meta">
            <span><strong>{total}</strong> 款已上线</span>
            <span>欢迎回来，旅人</span>
            <span>2026.12.27 更新</span>
        </div>
    </div>

    <div class="eui-game-grid">
{featured}

{cards}
    </div>

    <div class="eui-game-note">
        <span><i class="bi bi-stars" style="color:var(--eui-gold);margin-right:.45rem;"></i>找不到想玩的？下一颗星由你来命名。</span>
        <a href="/GameSuggestion">去提一个游戏建议 <i class="bi bi-arrow-up-right"></i></a>
    </div>
</div>
</main>
<span class="preview-tag">static preview · full 15 cards from real view markup</span>
</body>
</html>
'''
io.open(D + r'\full-preview.html', 'w', encoding='utf-8', newline='\n').write(html)
print('full-preview.html written:', len(html), 'chars; cards:', total)
