from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw, ImageFont

ROOT = Path(r"C:\Users\CSH\Desktop\1\.brand-artier")
OUT = ROOT / "out"
W, H, S = 1800, 1380, 2
PAPER = "#EDF4FF"
AZURE = "#79CAFF"
MUTED = "#8CA9D0"

def rgb(h):
    h = h.lstrip('#')
    return np.array([int(h[i:i+2], 16) for i in (0, 2, 4)], dtype=np.float32)

def gradient(w, h, c1, c2, direction=(0.55, 0.45)):
    c1, c2 = rgb(c1), rgb(c2)
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    dx, dy = direction
    t = ((xx / max(1, w - 1)) * dx + (yy / max(1, h - 1)) * dy) / (dx + dy)
    arr = c1 + (c2 - c1) * t[..., None]
    return Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8), "RGB").convert("RGBA")

# Deep-space backdrop with three diffuse blue light sources.
yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
t = (yy / (H - 1))
arr = rgb("#050916")[None, None, :] + (rgb("#0A1227") - rgb("#050916"))[None, None, :] * t[..., None]
for cx, cy, sx, sy, col, strength in [(1490, 150, 650, 430, "#153878", 0.58), (190, 1060, 630, 500, "#0B2C6D", 0.48), (1050, 1270, 800, 330, "#0D265C", 0.35)]:
    g = np.exp(-0.5 * (((xx - cx) / sx) ** 2 + ((yy - cy) / sy) ** 2)) * strength
    arr = arr + rgb(col)[None, None, :] * g[..., None]
canvas = Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8), "RGB").convert("RGBA").resize((W*S, H*S), Image.Resampling.BICUBIC)
draw = ImageDraw.Draw(canvas)

def font(size, kind="ui"):
    paths = {
        "ui": r"C:\Windows\Fonts\segoeui.ttf",
        "semi": r"C:\Windows\Fonts\seguisb.ttf",
        "mono": r"C:\Windows\Fonts\consola.ttf",
        "song": r"C:\Windows\Fonts\STSONG.TTF",
        "kai": r"C:\Windows\Fonts\STKAITI.TTF",
        "artier": str(ROOT / "source" / "ArtierEN" / "ArtierEN-2.ttf"),
    }
    return ImageFont.truetype(paths[kind], int(round(size * S)))

def text(x, y, s, size, color, kind="ui", anchor="ls", tracking=0.0):
    f = font(size, kind)
    if not tracking:
        draw.text((int(round(x*S)), int(round(y*S))), s, font=f, fill=color, anchor=anchor)
        return
    tr = tracking * S
    widths = [f.getlength(ch) for ch in s]
    total = sum(widths) + tr * (len(s) - 1)
    px = x*S
    if anchor.startswith("m"):
        px -= total / 2
    elif anchor.startswith("r"):
        px -= total
    for ch, cw in zip(s, widths):
        draw.text((round(px), round(y*S)), ch, font=f, fill=color, anchor="ls")
        px += cw + tr

def card(x, y, w, h, radius, stops, direction=(0.55, 0.45), border=None):
    g = gradient(w, h, *stops, direction=direction).resize((w*S, h*S), Image.Resampling.BICUBIC)
    mask = Image.new("L", (w*S, h*S), 0)
    ImageDraw.Draw(mask).rounded_rectangle((0, 0, w*S-1, h*S-1), radius=radius*S, fill=255)
    canvas.paste(g, (x*S, y*S), mask)
    if border:
        draw.rounded_rectangle((x*S, y*S, (x+w)*S-1, (y+h)*S-1), radius=radius*S, outline=border, width=S)

def paste_asset(name, x, y, width):
    im = Image.open(OUT / name).convert("RGBA")
    height = round(im.height * width / im.width)
    im = im.resize((round(width*S), round(height*S)), Image.Resampling.LANCZOS)
    canvas.alpha_composite(im, (int(round(x*S)), int(round(y*S))))
    return height

def star(cx, cy, r, color):
    pts = []
    for k in range(8):
        a = -np.pi/2 + k*np.pi/4
        rr = r if k % 2 == 0 else r * .22
        pts.append(((cx + np.cos(a)*rr)*S, (cy + np.sin(a)*rr)*S))
    draw.polygon(pts, fill=color)

def swatch(cx, cy, r, c1, c2):
    g = gradient(int(2*r*S), int(2*r*S), c1, c2).resize((int(2*r*S), int(2*r*S)), Image.Resampling.BICUBIC)
    mask = Image.new("L", (int(2*r*S), int(2*r*S)), 0)
    ImageDraw.Draw(mask).ellipse((0, 0, int(2*r*S)-1, int(2*r*S)-1), fill=255)
    canvas.paste(g, (int((cx-r)*S), int((cy-r)*S)), mask)
    draw.ellipse(((cx-r)*S, (cy-r)*S, (cx+r)*S, (cy+r)*S), outline="#D5E8FF", width=max(1, S))

# ── Folio ──────────────────────────────────────────────────────────────
star(85, 54, 12, "#72C6FF")
text(111, 61, "CHRIS HOPPER   /   IDENTITY STUDIES", 17, "#D3E6FF", tracking=2.45)
text(1728, 61, "EDITION III   /   THE WILD STROKE   /   2026", 17, "#92ACD3", anchor="rs", tracking=2.45)

# ── 01 · Primary night signature ───────────────────────────────────────
card(70, 105, 1660, 545, 34, ("#071026", "#0D214B"), border=(123, 176, 255, 45))
text(126, 164, "01  /  PRIMARY SIGNATURE", 17, "#8BCBFF", tracking=2.8)
text(1674, 164, "THE WILD STROKE", 17, "#8BCBFF", anchor="rs", tracking=2.8)
paste_asset("chris-hopper-logo-on-dark.png", 280, 230, 1240)
text(900, 548, "把灵感，写成自己的名字。", 43, "#F0F6FF", kind="song", anchor="ms")
text(900, 615, "ARTIEREN   /   A SIGNATURE CUT IN BLUE", 17, "#7FB5EB", anchor="ms", tracking=3.45)

# ── 02 · Light surface ────────────────────────────────────────────────
card(70, 700, 780, 455, 26, ("#F8FBFF", "#E8F1FF"), direction=(0.3, 0.7))
# Very pale orbit lines: the same quiet graphic language as the site.
orbits = Image.new("RGBA", canvas.size, (0, 0, 0, 0))
od = ImageDraw.Draw(orbits)
od.ellipse((478*S, 763*S, 910*S, 1195*S), outline=(35, 91, 180, 34), width=S)
od.ellipse((545*S, 807*S, 868*S, 1130*S), outline=(35, 91, 180, 24), width=S)
clip = Image.new("L", canvas.size, 0)
ImageDraw.Draw(clip).rounded_rectangle((70*S, 700*S, 850*S-1, 1155*S-1), radius=26*S, fill=255)
orbit_alpha = (np.asarray(orbits.getchannel("A"), dtype=np.float32) * np.asarray(clip, dtype=np.float32) / 255).astype(np.uint8)
orbits.putalpha(Image.fromarray(orbit_alpha, "L"))
canvas.alpha_composite(orbits)
text(114, 750, "02  /  LIGHT SURFACE", 17, "#365A96", tracking=2.6)
text(808, 750, "SAPPHIRE INK", 17, "#4F6D9F", anchor="rs", tracking=2.6)
paste_asset("chris-hopper-logo-on-light.png", 123, 804, 674)
text(460, 1009, "墨色为名，深蓝为印。", 36, "#102B68", kind="song", anchor="ms")
text(460, 1094, "A QUIET COUNTERPART FOR PAPER", 16, "#5674A3", anchor="ms", tracking=3.05)

# ── 03 · The imprint alone ─────────────────────────────────────────────
card(884, 700, 390, 455, 26, ("#091127", "#102451"), border=(123, 176, 255, 42))
text(923, 750, "03  /  THE IMPRINT", 17, "#8BCBFF", tracking=2.55)
paste_asset("chris-hopper-mark-on-dark.png", 942, 810, 274)
text(1079, 1060, "A stroke of one’s own.", 30, "#B8DCFF", kind="artier", anchor="ms", tracking=.25)
text(1079, 1105, "CUT FROM THE SAME GESTURE", 15, "#84A2CD", anchor="ms", tracking=2.35)

# ── 04 · The sapphire tile ─────────────────────────────────────────────
card(1298, 700, 412, 455, 26, ("#0A132C", "#0E2047"), border=(123, 176, 255, 42))
text(1338, 750, "04  /  APP ICON", 17, "#8BCBFF", tracking=2.65)
text(1670, 750, "16 — 180 PX", 15, "#86A3D0", anchor="rs", tracking=1.55)
paste_asset("chris-hopper-favicon-256.png", 1420, 781, 168)
x = 1398
for sz, gap in [(64, 16), (48, 14), (32, 12), (16, 0)]:
    paste_asset(f"chris-hopper-favicon-{sz}.png", x, 1008 + (64-sz)//2, sz)
    x += sz + gap
text(1504, 1105, "SAPPHIRE TILE   /   ICE CUT", 15, "#8FAED8", anchor="ms", tracking=2.25)

# ── 05 · Materials ─────────────────────────────────────────────────────
draw.line((70*S, 1200*S, 1728*S, 1200*S), fill=(127, 166, 230, 48), width=S)
text(72, 1252, "05  /  MATERIALS", 17, "#96C8FF", tracking=2.7)
items = [
    (397, "#72C6FF", "#1D62E8", "NIGHT AZURE", "#72C6FF  →  #1D62E8   /   ON DARK"),
    (737, "#071A4B", "#1A54BE", "SAPPHIRE INK", "#071A4B  →  #1A54BE   /   ON LIGHT"),
    (1084, "#F5FBFF", "#A8D8FF", "ICE HIGHLIGHT", "#F5FBFF  →  #A8D8FF   /   ICON CUT"),
    (1431, "#2665E8", "#06133F", "MIDNIGHT TILE", "#2665E8  →  #06133F   /   APP BASE"),
]
for x, c1, c2, name, detail in items:
    swatch(x, 1252, 16, c1, c2)
    text(x + 31, 1248, name, 15.5, "#DDEBFF", kind="semi", tracking=1.65)
    text(x + 31, 1277, detail, 13.5, "#8EAAD2", tracking=1.25)

# ── Colophon ───────────────────────────────────────────────────────────
draw.line((70*S, 1317*S, 1728*S, 1317*S), fill=(127, 166, 230, 42), width=S)
text(72, 1355, "BOLD   ·   BLUE   ·   UNMISTAKABLY YOURS", 16, "#8EB8EC", tracking=2.8)
text(1728, 1355, "ARTIEREN   /   OUTLINED SIGNATURE", 16, "#8EA9D0", anchor="rs", tracking=2.8)

final = canvas.convert("RGB").resize((W, H), Image.Resampling.LANCZOS)
final.save(OUT / "chris-hopper-showcase.png", optimize=True)
print("showcase", final.size, (OUT / "chris-hopper-showcase.png").stat().st_size)
