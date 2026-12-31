# -*- coding: utf-8 -*-
"""Round 4: convert the 81 Agnes PNGs (C:\\Users\\CSH\\Desktop\\Agnes出图\\round4\\{sku}.png)
into 960x960 optimized JPEGs in wwwroot/pack-sort/images/products/{sku}.jpg and build contact sheets."""
from pathlib import Path
import json, sys
from PIL import Image, ImageDraw, ImageFont

ROOT = Path(r"C:\Users\CSH\Desktop\1")
SRC = Path(r"C:\Users\CSH\Desktop\Agnes出图\round4")
OUT = ROOT / "wwwroot" / "pack-sort" / "images" / "products"
SHOTS = ROOT / "docs" / "pack-sort" / "screenshots"
OUT.mkdir(parents=True, exist_ok=True)
SHOTS.mkdir(parents=True, exist_ok=True)

items = json.loads((ROOT / "scripts" / "pack-sort" / "round4_goods.json").read_text(encoding="utf-8"))["new"]
only = set(sys.argv[1:])  # optional sku filter
missing, done = [], []
for it in items:
    sku = it["sku"]
    if only and sku not in only:
        continue
    cand = [SRC / f"{sku}.png", SRC / f"{sku}.jpg", SRC / f"{sku}.webp"]
    src = next((p for p in cand if p.exists()), None)
    if not src:
        missing.append(sku)
        continue
    im = Image.open(src).convert("RGB")
    if im.width != im.height:
        side = min(im.size)
        left = (im.width - side) // 2
        top = (im.height - side) // 2
        im = im.crop((left, top, left + side, top + side))
    im = im.resize((960, 960), Image.LANCZOS)
    out = OUT / f"{sku}.jpg"
    im.save(out, "JPEG", quality=88, optimize=True, progressive=True)
    done.append((it, im, src))
print(f"converted={len(done)} missing={len(missing)}")
if missing:
    print("MISSING:", ", ".join(missing))

# Contact sheets in 4 batches mirroring art tasks (interleaved), only built for full set.
if not only and not missing:
    try:
        font = ImageFont.truetype(r"C:\Windows\Fonts\msyhbd.ttc", 20)
    except Exception:
        font = ImageFont.load_default()
    batches = [[], [], [], []]
    for i, it in enumerate(items):
        p = OUT / f"{it['sku']}.jpg"
        batches[i % 4].append((it, Image.open(p).convert("RGB").resize((300, 300), Image.LANCZOS)))
    for bi, batch in enumerate(batches):
        cols = 5
        rows = (len(batch) + cols - 1) // cols
        pad, cap = 14, 34
        sheet = Image.new("RGB", (cols * (300 + pad) + pad, rows * (300 + cap + pad) + pad), "#11151f")
        d = ImageDraw.Draw(sheet)
        for i, (it, im) in enumerate(batch):
            x = pad + (i % cols) * (300 + pad)
            y = pad + (i // cols) * (300 + cap + pad)
            sheet.paste(im, (x, y))
            d.text((x + 6, y + 300 + 4), f"{it['sku']} · {it['name']}", fill="#f5f0e6", font=font)
        out = SHOTS / f"00d-r4-products-{'abcd'[bi]}.jpg"
        sheet.save(out, "JPEG", quality=84)
        print("sheet:", out.name, sheet.size)
