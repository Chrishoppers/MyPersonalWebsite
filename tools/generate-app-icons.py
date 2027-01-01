"""Generate the refreshed Chris Hopper Android / PWA icons.

Usage (from repo root):
    python tools/generate-app-icons.py

Design: midnight-blue gradient tile, soft aurora glow, pale-blue CH monogram and
a small warm-gold four-point star (echoing the site's gold accents).
Requires Pillow + numpy.
"""

from __future__ import annotations

import math
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter


ROOT = Path(__file__).resolve().parent.parent
SOURCE_MARK = ROOT / "wwwroot" / "images" / "brand" / "chris-hopper-mark-on-dark.png"
ANDROID_RES = ROOT / "android" / "ChrisHopperApp" / "Resources"
PWA_DIR = ROOT / "wwwroot" / "images" / "pwa"
SS = 4  # supersampling factor


def make_background(size: int) -> Image.Image:
    y, x = np.mgrid[0:size, 0:size].astype(np.float32)
    x /= max(1, size - 1)
    y /= max(1, size - 1)

    # Deep navy diagonal gradient.
    t = np.clip((0.55 * x + 0.45 * y), 0.0, 1.0)[..., None]
    top = np.array([17, 27, 68], dtype=np.float32)
    bottom = np.array([4, 6, 17], dtype=np.float32)
    rgb = top * (1.0 - t) + bottom * t

    # Cool aurora bloom behind the monogram.
    d = np.sqrt((x - 0.50) ** 2 + (y - 0.46) ** 2)
    cool = np.clip(1.0 - d / 0.60, 0.0, 1.0) ** 2.1
    rgb += cool[..., None] * np.array([24, 70, 170], dtype=np.float32)

    # A faint warm ember near the star so the accent feels intentional.
    d2 = np.sqrt((x - 0.74) ** 2 + (y - 0.27) ** 2)
    warm = np.clip(1.0 - d2 / 0.30, 0.0, 1.0) ** 2.6
    rgb += warm[..., None] * np.array([64, 48, 22], dtype=np.float32)

    # Vignette to keep the tile edges calm.
    vignette = np.clip(np.sqrt((x - 0.5) ** 2 + (y - 0.5) ** 2) - 0.38, 0.0, 1.0) * 0.35
    rgb *= (1.0 - vignette[..., None])

    return Image.fromarray(np.clip(rgb, 0, 255).astype(np.uint8), "RGB").convert("RGBA")


def gradient_mark(target_w: int, target_h: int) -> Image.Image:
    """Pale-cyan to azure gradient applied to the CH monogram alpha mask."""
    src = Image.open(SOURCE_MARK).convert("RGBA")
    bbox = src.getchannel("A").getbbox()
    src = src.crop(bbox).resize((target_w, target_h), Image.Resampling.LANCZOS)
    alpha = src.getchannel("A")
    yy, xx = np.mgrid[0:target_h, 0:target_w].astype(np.float32)
    t = np.clip((xx / max(1, target_w - 1) * 0.55 + yy / max(1, target_h - 1) * 0.45), 0, 1)[..., None]
    start = np.array([233, 246, 255], dtype=np.float32)
    end = np.array([86, 172, 255], dtype=np.float32)
    rgb = (start * (1.0 - t) + end * t).astype(np.uint8)
    out = Image.fromarray(rgb, "RGB").convert("RGBA")
    out.putalpha(alpha)
    return out


def draw_star(draw: ImageDraw.ImageDraw, cx: float, cy: float, radius: float, color: tuple[int, int, int, int]) -> None:
    points = []
    for i in range(8):
        angle = -math.pi / 2 + i * math.pi / 4
        r = radius if i % 2 == 0 else radius * 0.34
        points.append((cx + math.cos(angle) * r, cy + math.sin(angle) * r))
    draw.polygon(points, fill=color)


def add_scaled_layer(base: Image.Image, layer: Image.Image) -> None:
    base.alpha_composite(layer)


def render_adaptive_foreground(size: int) -> Image.Image:
    w = size * SS
    canvas = Image.new("RGBA", (w, w), (0, 0, 0, 0))

    # CH monogram centred in the adaptive-icon safe zone.
    logo_w = int(round(size * 0.4815)) * SS
    logo_h = int(round(logo_w * 497 / 720))
    logo = gradient_mark(logo_w, logo_h)
    lx = (w - logo_w) // 2
    ly = (w - logo_h) // 2

    mask = Image.new("L", (w, w), 0)
    mask.paste(logo.getchannel("A"), (lx, ly))

    # Soft blue glow behind the letters.
    glow = Image.new("RGBA", (w, w), (0, 0, 0, 0))
    glow.putalpha(mask.point(lambda a: int(a * 0.42)))
    glow = glow.filter(ImageFilter.GaussianBlur(radius=11 * SS))
    blue = Image.new("RGBA", (w, w), (64, 150, 255, 0))
    blue.putalpha(glow.getchannel("A"))
    canvas.alpha_composite(blue)

    # Subtle drop shadow for depth.
    shadow = Image.new("RGBA", (w, w), (0, 0, 0, 0))
    shadow.paste(Image.new("RGBA", (logo_w, logo_h), (0, 0, 0, 150)), (lx, ly + int(2.4 * SS)), mask=logo.getchannel("A"))
    shadow = shadow.filter(ImageFilter.GaussianBlur(radius=4 * SS))
    canvas.alpha_composite(shadow)
    canvas.alpha_composite(logo, (lx, ly))

    # Warm gold four-point star + tiny companion dot.
    star_layer = Image.new("RGBA", (w, w), (0, 0, 0, 0))
    sd = ImageDraw.Draw(star_layer)
    sx, sy = size * 0.727 * SS, size * 0.359 * SS
    draw_star(sd, sx, sy, size * 0.0215 * SS, (250, 223, 164, 255))
    dx, dy = size * 0.272 * SS, size * 0.658 * SS
    sd.ellipse((dx - size * 0.0085 * SS, dy - size * 0.0085 * SS, dx + size * 0.0085 * SS, dy + size * 0.0085 * SS), fill=(242, 207, 141, 235))
    glow_star = star_layer.filter(ImageFilter.GaussianBlur(radius=5 * SS))
    canvas.alpha_composite(glow_star)
    canvas.alpha_composite(star_layer)

    return canvas.resize((size, size), Image.Resampling.LANCZOS)


def render_legacy(size: int, shape: str = "rounded") -> Image.Image:
    """shape: rounded | round | square (full-bleed)."""
    w = size * SS
    bg = make_background(size).resize((w, w), Image.Resampling.BICUBIC)
    canvas = Image.new("RGBA", (w, w), (0, 0, 0, 0))

    # Tiny deterministic stars on the background.
    rng = np.random.default_rng(20270101)
    star_layer = Image.new("RGBA", (w, w), (0, 0, 0, 0))
    sd = ImageDraw.Draw(star_layer)
    for _ in range(26):
        px = float(rng.uniform(0.06, 0.94)) * w
        py = float(rng.uniform(0.06, 0.94)) * w
        radius = float(rng.uniform(0.45, 1.25)) * SS
        alpha = int(rng.uniform(28, 95))
        tint = (205, 226, 255, alpha) if rng.random() < 0.8 else (248, 222, 168, alpha)
        sd.ellipse((px - radius, py - radius, px + radius, py + radius), fill=tint)
    canvas.alpha_composite(bg)
    canvas.alpha_composite(star_layer)

    # Monogram.
    if shape == "round":
        logo_ratio, cy_ratio = 0.52, 0.515
        star_xy, star_r = (0.775, 0.30), 0.043
        dot_xy, dot_r = (0.265, 0.745), 0.016
    else:
        logo_ratio, cy_ratio = 0.585, 0.515
        star_xy, star_r = (0.775, 0.295), 0.050
        dot_xy, dot_r = (0.262, 0.75), 0.018

    logo_w = int(round(size * logo_ratio)) * SS
    logo_h = int(round(logo_w * 497 / 720))
    logo = gradient_mark(logo_w, logo_h)
    lx = (w - logo_w) // 2
    ly = int(round(w * cy_ratio)) - logo_h // 2

    mask = Image.new("L", (w, w), 0)
    mask.paste(logo.getchannel("A"), (lx, ly))
    glow = Image.new("RGBA", (w, w), (0, 0, 0, 0))
    glow.putalpha(mask.point(lambda a: int(a * 0.36)))
    glow = glow.filter(ImageFilter.GaussianBlur(radius=8 * SS))
    blue = Image.new("RGBA", (w, w), (64, 150, 255, 0))
    blue.putalpha(glow.getchannel("A"))
    canvas.alpha_composite(blue)
    canvas.alpha_composite(logo, (lx, ly))

    star_layer = Image.new("RGBA", (w, w), (0, 0, 0, 0))
    sd = ImageDraw.Draw(star_layer)
    sx, sy = w * star_xy[0], w * star_xy[1]
    draw_star(sd, sx, sy, w * star_r, (250, 223, 164, 255))
    dx, dy = w * dot_xy[0], w * dot_xy[1]
    dr = w * dot_r
    sd.ellipse((dx - dr, dy - dr, dx + dr, dy + dr), fill=(242, 207, 141, 235))
    canvas.alpha_composite(star_layer.filter(ImageFilter.GaussianBlur(radius=3.5 * SS)))
    canvas.alpha_composite(star_layer)

    # Shape mask / rim.
    if shape in ("rounded", "round"):
        shape_mask = Image.new("L", (w, w), 0)
        md = ImageDraw.Draw(shape_mask)
        if shape == "rounded":
            radius = int(w * 0.22)
            md.rounded_rectangle((0, 0, w - 1, w - 1), radius=radius, fill=255)
        else:
            md.ellipse((0, 0, w - 1, w - 1), fill=255)
        result = Image.new("RGBA", (w, w), (0, 0, 0, 0))
        result.paste(canvas, (0, 0), shape_mask)

        # Soft inner rim highlight.
        rim = Image.new("RGBA", (w, w), (0, 0, 0, 0))
        rd = ImageDraw.Draw(rim)
        inset = int(1.1 * SS)
        if shape == "rounded":
            rd.rounded_rectangle((inset, inset, w - 1 - inset, w - 1 - inset), radius=radius - inset, outline=(150, 180, 240, 52), width=max(1, int(1.0 * SS)))
        else:
            rd.ellipse((inset, inset, w - 1 - inset, w - 1 - inset), outline=(150, 180, 240, 46), width=max(1, int(1.0 * SS)))
        result.alpha_composite(rim)
        canvas = result

    return canvas.resize((size, size), Image.Resampling.LANCZOS)


def main() -> None:
    # Android legacy icons.
    densities = {"mdpi": 48, "hdpi": 72, "xhdpi": 96, "xxhdpi": 144, "xxxhdpi": 192}
    adaptive_sizes = {"mdpi": 108, "hdpi": 162, "xhdpi": 216, "xxhdpi": 324, "xxxhdpi": 432}
    for density, size in densities.items():
        folder = ANDROID_RES / f"mipmap-{density}"
        folder.mkdir(parents=True, exist_ok=True)
        render_legacy(size, "rounded").save(folder / "appicon.png", "PNG", optimize=True)
        render_legacy(size, "round").save(folder / "appicon_round.png", "PNG", optimize=True)

    for density, size in adaptive_sizes.items():
        folder = ANDROID_RES / f"mipmap-{density}"
        make_background(size).save(folder / "appicon_background.png", "PNG", optimize=True)
        render_adaptive_foreground(size).save(folder / "appicon_foreground.png", "PNG", optimize=True)

    # PWA / iOS home-screen icons.
    PWA_DIR.mkdir(parents=True, exist_ok=True)
    render_legacy(192, "rounded").save(PWA_DIR / "icon-192.png", "PNG", optimize=True)
    render_legacy(512, "rounded").save(PWA_DIR / "icon-512.png", "PNG", optimize=True)
    render_legacy(180, "square").save(PWA_DIR / "apple-touch-icon-180.png", "PNG", optimize=True)
    maskable = make_background(512)
    fg = render_adaptive_foreground(512)
    maskable.alpha_composite(fg)
    maskable.save(PWA_DIR / "icon-maskable-512.png", "PNG", optimize=True)

    print("Icons generated.")


if __name__ == "__main__":
    main()
