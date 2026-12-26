from pathlib import Path
from fontTools.ttLib import TTFont
from PIL import Image

root = Path(r"C:\Users\CSH\Desktop\1\.brand-artier")
out = root / "out"
f = TTFont(root / "source" / "ArtierEN" / "ArtierEN-2.ttf")
f.flavor = "woff2"
f.save(out / "artier-en.woff2")
check = TTFont(out / "artier-en.woff2")
print("WOFF2", (out / "artier-en.woff2").stat().st_size, check["name"].getDebugName(6), len(check.getGlyphOrder()))
sizes = [16, 32, 48, 64, 128, 256]
imgs = [Image.open(out / f"chris-hopper-favicon-{n}.png").convert("RGBA") for n in sizes]
big = imgs[-1]
big.save(out / "chris-hopper-favicon.ico", format="ICO", sizes=[(n, n) for n in sizes], append_images=imgs[:-1])
ico = Image.open(out / "chris-hopper-favicon.ico")
print("ICO", (out / "chris-hopper-favicon.ico").stat().st_size, sorted(ico.ico.sizes()), "frames", getattr(ico, "n_frames", None))
for n in sizes:
    ico.size = (n, n)
    print("ICO frame", n, ico.size, ico.mode)
