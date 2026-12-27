# -*- coding: utf-8 -*-
"""Copy generated product illustrations into the web app as optimized JPEGs and build a contact sheet."""
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

ROOT = Path(r"C:\Users\CSH\Desktop\1")
SRC = Path(r"C:\Users\CSH\Desktop\Agnes出图")
OUT = ROOT / "wwwroot" / "pack-sort" / "images" / "products"
OUT.mkdir(parents=True, exist_ok=True)

MAP = [
    ("earbuds", "无线降噪耳机", "agnes-2026-12-27_03-18-58.png"),
    ("smartwatch", "智能手表", "agnes-2026-12-27_03-19-07.png"),
    ("speaker", "复古蓝牙音箱", "agnes-2026-12-27_03-19-16.png"),
    ("aroma", "香薰精油礼盒", "agnes-2026-12-27_03-19-25.png"),
    ("gas", "户外卡式炉气罐", "agnes-2026-12-27_03-19-34.png"),
    ("keyboard", "机械键盘", "agnes-2026-12-27_03-19-48.png"),
    ("stove", "便携酒精炉套装", "agnes-2026-12-27_03-19-57.png"),
    ("vase", "玻璃花瓶", "agnes-2026-12-27_03-20-06.png"),
    ("purifier", "空气净化器", "agnes-2026-12-27_03-20-15.png"),
    ("table", "露营折叠桌", "agnes-2026-12-27_03-20-24.png"),
]

tiles = []
for key, name, fname in MAP:
    im = Image.open(SRC / fname).convert("RGB")
    print(key, "source", im.size)
    side = min(im.size)
    left = (im.width - side) // 2
    top = (im.height - side) // 2
    im = im.crop((left, top, left + side, top + side)).resize((960, 960), Image.LANCZOS)
    out = OUT / f"{key}.jpg"
    im.save(out, "JPEG", quality=88, optimize=True, progressive=True)
    print("  ->", out.name, out.stat().st_size // 1024, "KB")
    tiles.append((key, name, im.resize((360, 360), Image.LANCZOS)))

cols, rows = 5, 2
pad, cap = 18, 44
sheet = Image.new("RGB", (cols * (360 + pad) + pad, rows * (360 + cap + pad) + pad), "#11151f")
d = ImageDraw.Draw(sheet)
try:
    font = ImageFont.truetype(r"C:\Windows\Fonts\msyhbd.ttc", 24)
except Exception:
    font = ImageFont.load_default()
for i, (key, name, im) in enumerate(tiles):
    cx = i % cols
    cy = i // cols
    x = pad + cx * (360 + pad)
    y = pad + cy * (360 + cap + pad)
    sheet.paste(im, (x, y))
    d.text((x + 8, y + 360 + 6), f"{key} · {name}", fill="#f5f0e6", font=font)
out = ROOT / "scripts" / "pack-sort" / "_products_contact_sheet.jpg"
sheet.save(out, "JPEG", quality=86)
print("contact sheet:", out)
