# -*- coding: utf-8 -*-
"""Round-3 product photos: centre-crop to square, normalise to 960x960 RGB JPEG q86,
and build a 3x3 contact sheet. Raw generations stay untouched in ./raw."""
from pathlib import Path
import json
from PIL import Image, ImageDraw, ImageFont, ImageStat

ROOT = Path(r"C:\Users\CSH\Desktop\1")
HERE = ROOT / "scripts" / "pack-sort" / "_art-round3"
RAW = HERE / "raw"
FIN = HERE / "final"
OUT = ROOT / "wwwroot" / "pack-sort" / "images" / "products"
FIN.mkdir(parents=True, exist_ok=True)
OUT.mkdir(parents=True, exist_ok=True)

ITEMS = [
    ("tablet", "tablet.jpg", "平板电脑", "tablet.png"),
    ("poster_roll", "poster_roll.jpg", "限量艺术海报卷", "poster_roll.png"),
    ("coffee", "coffee.jpg", "精品咖啡豆礼盒", "coffee.png"),
    ("ssd", "ssd.jpg", "移动固态硬盘", "ssd.png"),
    ("certificates", "certificates.jpg", "资质证照文件", "certificates.png"),
    ("icecream", "icecream.jpg", "手工冰淇淋礼盒", "icecream.png"),
    ("ring", "ring.jpg", "星芒钻戒", "ring.png"),
    ("figure", "figure.jpg", "限量典藏手办", "figure.png"),
    ("powerstation", "powerstation.jpg", "户外储能电源", "powerstation.png"),
]

SIZE = 960
JPEG_QUALITY = 86
manifest = []

print("== existing references (mean RGB) ==")
for name in ("earbuds.jpg", "aroma.jpg", "smartwatch.jpg", "mattress.jpg", "camera.jpg"):
    p = OUT / name
    im = Image.open(p).convert("RGB")
    st = ImageStat.Stat(im)
    print(f"  {name:14s} {im.size} meanRGB={tuple(round(x) for x in st.mean)}")

print("== normalise ==")
for key, fname, cn, raw_name in ITEMS:
    src = RAW / raw_name
    im = Image.open(src).convert("RGB")
    w, h = im.size
    side = min(w, h)
    left = (w - side) // 2
    top = (h - side) // 2
    im = im.crop((left, top, left + side, top + side)).resize((SIZE, SIZE), Image.LANCZOS)
    dst = OUT / fname
    im.save(dst, "JPEG", quality=JPEG_QUALITY, optimize=True, progressive=True)
    im.save(FIN / fname, "JPEG", quality=JPEG_QUALITY, optimize=True, progressive=True)
    st = ImageStat.Stat(im)
    raw_size = src.stat().st_size
    out_size = dst.stat().st_size
    mean = [round(x) for x in st.mean]
    print(f"  {key:12s} raw={w}x{h} ({raw_size//1024} KB) -> {dst.name} {im.size} {im.mode} {out_size//1024} KB meanRGB={mean}")
    manifest.append({
        "sku": key, "file": fname, "cn": cn, "source_raw": f"_art-round3/raw/{raw_name}",
        "raw_px": [w, h], "raw_bytes": raw_size, "out_px": [SIZE, SIZE],
        "out_bytes": out_size, "jpeg_quality": JPEG_QUALITY, "mean_rgb": mean,
    })

# --- contact sheet: 3 cols x 3 rows, 380 px tiles, dark backdrop ---
TILE, PAD, CAP = 380, 20, 62
COLS, ROWS = 3, 3
W = COLS * TILE + (COLS + 1) * PAD
H = ROWS * (TILE + CAP) + (ROWS + 1) * PAD
BG = "#11151f"
sheet = Image.new("RGB", (W, H), BG)
d = ImageDraw.Draw(sheet)
try:
    font_en = ImageFont.truetype(r"C:\Windows\Fonts\segoeuib.ttf", 22)
    font_cn = ImageFont.truetype(r"C:\Windows\Fonts\msyhbd.ttc", 21)
except Exception:
    font_en = font_cn = ImageFont.load_default()

for i, (key, fname, cn, _raw) in enumerate(ITEMS):
    cx = i % COLS
    cy = i // COLS
    x = PAD + cx * (TILE + PAD)
    y = PAD + cy * (TILE + CAP + PAD)
    tile = Image.open(FIN / fname).convert("RGB").resize((TILE, TILE), Image.LANCZOS)
    sheet.paste(tile, (x, y))
    tx = x + 4
    ty = y + TILE + 14
    d.text((tx, ty), fname, fill="#f5f0e6", font=font_en)
    en_w = d.textlength(fname, font=font_en)
    d.text((tx + en_w + 12, ty - 1), "· " + cn, fill="#c9bfa8", font=font_cn)

sheet_path = HERE / "round3_products_contact_sheet.jpg"
sheet.save(sheet_path, "JPEG", quality=88, optimize=True, progressive=True)
print(f"contact sheet: {sheet_path} {sheet.size} {sheet_path.stat().st_size//1024} KB")

(HERE / "manifest.json").write_text(json.dumps({
    "sheet": "round3_products_contact_sheet.jpg",
    "tile": TILE, "cols": COLS, "rows": ROWS,
    "items": manifest,
}, ensure_ascii=False, indent=2), encoding="utf-8")
