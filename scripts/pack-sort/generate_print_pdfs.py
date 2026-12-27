# -*- coding: utf-8 -*-
"""PackFlow — printable A4 sheets + preview PNGs for the packing/sorting game.

Design system: "Aurora Warehouse · PackFlow" (warm paper, ink navy, safety amber).

Outputs (wwwroot/pack-sort/print/), three difficulty kits — BASIC L1 / ADVANCED L2 / MASTER L3:
    BASIC (original names, 24 barcodes)
        packaging-specs.pdf   1 page  — 6 spec cards (XS S M L XL XXL), 2 x 3
        labels.pdf            1 page  — 8 shipping labels, 2 x 4
        numeric-cards.pdf     1 page  — 10 digit confirmation cards (0–9), 2 x 5
        all-in-one.pdf        3 pages — specs, labels, numeric cards in that order
        preview-specs.png, preview-labels.png, preview-numeric.png
    ADVANCED (advanced-*.pdf, 30 barcodes)
        advanced-packaging-specs.pdf  1 page  — 8 spec cards (XS S BAG M L XL XXL MEGA), 2 x 4 ledger
        advanced-labels.pdf           1 page  — 12 shipping labels, 2 x 6 compact
        advanced-numeric-cards.pdf    1 page  — 10 digit cards, 2 x 5
        advanced-all-in-one.pdf       3 pages — same order
        preview-advanced-specs.png, preview-advanced-labels.png, preview-advanced-numeric.png
    MASTER (master-*.pdf, 36 barcodes)
        master-packaging-specs.pdf    1 page  — 10 spec cards (XS S BAG M DOC L XL XXL CRATE MEGA), 2 x 5 ledger
        master-labels.pdf             1 page  — 16 shipping labels, 2 x 8 slim
        master-numeric-cards.pdf      1 page  — 10 digit cards, 2 x 5
        master-all-in-one.pdf         3 pages — same order
        preview-master-specs.png, preview-master-labels.png, preview-master-numeric.png
    Every preview is 1320 px wide; 12 PDFs and 9 previews in total, 90 barcodes across the three kits.

Every barcode is a vector Code 128-B symbol drawn from the standard pattern table
with an explicit 10-module quiet zone on each side.  Raw values are ASCII and are
encoded verbatim (case sensitive).

Anti-spoiler rule: raw barcode payloads (PSSPEC:… / PSLABEL:… / PSNUM:…) never
appear as human-readable text on a card and never enter the PDF text layer.
Cards only show the human-facing name / big digit; the payload lives in the bars.
`verify_pdfs()` asserts this for every PDF.

Run with the bundled Python (reportlab, zxing-cpp, Pillow, pypdf, PyMuPDF):
    python scripts/pack-sort/generate_print_pdfs.py

The script regenerates every artefact, then verifies PDFs with pypdf and decodes
every barcode from 300-DPI (and 200-DPI) rasterisations with zxing-cpp.  A JSON
evidence report is written next to this script (print-verification.json).

Note: `print-verification.json` is an internal QA artefact under scripts/ (not
served by the web app), so it necessarily records the expected payloads.
"""

from __future__ import annotations

import json
import sys
import time
from dataclasses import dataclass
from datetime import datetime, timezone
from pathlib import Path

from PIL import Image, ImageFilter
from reportlab.graphics.barcode.code128 import _patterns as CODE128_PATTERNS
from reportlab.lib.colors import HexColor
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.pdfgen import canvas

try:
    import fitz  # PyMuPDF
except Exception as exc:  # pragma: no cover
    raise SystemExit(
        "PyMuPDF (fitz) is required for rasterisation/verification. "
        "Install with: python -m pip install pymupdf\n" + repr(exc)
    )

ROOT = Path(__file__).resolve().parents[2]
OUT_DIR = ROOT / "wwwroot" / "pack-sort" / "print"
REPORT_PATH = Path(__file__).resolve().parent / "print-verification.json"

U = 72.0 / 25.4          # points per millimetre
PAGE_W, PAGE_H = 210.0, 297.0   # A4 portrait, mm

# ----------------------------------------------------------------------------
# Palette
# ----------------------------------------------------------------------------
PAPER = HexColor("#FAF7F1")
WHITE = HexColor("#FFFFFF")
INK = HexColor("#10151F")
AMBER = HexColor("#F2A93B")
AMBER_DEEP = HexColor("#D98F24")
AMBER_INK = HexColor("#A8640A")
MUTED = HexColor("#6E7280")
FAINT = HexColor("#979287")
HAIR = HexColor("#E5DED2")
RULE = HexColor("#D9D1C3")
CUT_DARK = HexColor("#8F8677")
CUT_LIGHT = HexColor("#FAF7F1")
CODE_INK = HexColor("#0C0F16")
NAVY_LINE = HexColor("#B9BEC9")

# ----------------------------------------------------------------------------
# Fonts (all present on Windows 10/11; Microsoft YaHei carries both CJK + Latin)
# ----------------------------------------------------------------------------
FONT_DIR = Path(r"C:\Windows\Fonts")
FONT_FILES = {
    "YaHei": ("msyh.ttc", 0),
    "YaHeiBold": ("msyhbd.ttc", 0),
    "YaHeiLight": ("msyhl.ttc", 0),
    "Segoe": ("segoeui.ttf", 0),
    "SegoeSemi": ("seguisb.ttf", 0),
    "SegoeBold": ("segoeuib.ttf", 0),
    "Consolas": ("consola.ttf", 0),
    "ConsolasBold": ("consolab.ttf", 0),
    "ArialBlack": ("ariblk.ttf", 0),
}


def register_fonts() -> None:
    for name, (filename, index) in FONT_FILES.items():
        path = FONT_DIR / filename
        if not path.exists():
            raise SystemExit(f"Required font missing: {path}")
        pdfmetrics.registerFont(TTFont(name, str(path), subfontIndex=index))


# ----------------------------------------------------------------------------
# Data — raw barcode values are EXACT and case-sensitive
# ----------------------------------------------------------------------------
@dataclass(frozen=True)
class Spec:
    letter: str
    cn: str
    en: str
    dims: str          # e.g. "22 × 16 × 10"
    load: str          # e.g. "1.5"
    material: str      # e.g. "三层瓦楞"
    code: str


@dataclass(frozen=True)
class Label:
    key: str
    cn: str
    en: str
    instruction: str
    instruction_en: str
    base: str
    deep: str
    strip: str
    ink_text: bool
    icon: str
    code: str
    badge_ink: bool = False      # dark pictogram badge (used by ORIENT)


SPECS = [
    Spec("XS", "迷你号", "MINI", "16 × 14 × 9", "0.8", "三层瓦楞", "PSSPEC:XS"),
    Spec("S", "小号", "SMALL", "22 × 16 × 10", "1.5", "三层瓦楞", "PSSPEC:S"),
    Spec("M", "中号", "MEDIUM", "30 × 20 × 15", "4", "三层瓦楞", "PSSPEC:M"),
    Spec("L", "大号", "LARGE", "40 × 30 × 20", "8", "五层加强瓦楞", "PSSPEC:L"),
    Spec("XL", "加大号", "EXTRA LARGE", "60 × 40 × 30", "15", "五层加强瓦楞 + 护角", "PSSPEC:XL"),
    Spec("XXL", "超大号", "JUMBO", "80 × 60 × 50", "25", "五层加强瓦楞 + 护角 + 打包带", "PSSPEC:XXL"),
]

LABELS = [
    Label(
        key="ELEC", cn="电子产品", en="ELECTRONICS",
        instruction="防潮防静电 · 请勿重压",
        instruction_en="Keep dry · Anti-static · Do not crush",
        base="#1C4AD4", deep="#15358F", strip="#12308A",
        ink_text=False, icon="elec", code="PSLABEL:ELEC",
    ),
    Label(
        key="FRAGILE", cn="轻拿轻放", en="HANDLE WITH CARE",
        instruction="易碎物品 · 小心轻放",
        instruction_en="Fragile · Handle with care",
        base="#F2A93B", deep="#7A4A08", strip="#10151F",
        ink_text=True, icon="fragile", code="PSLABEL:FRAGILE",
    ),
    Label(
        key="FLAMMABLE", cn="易燃易爆", en="FLAMMABLE",
        instruction="远离火源 · 单独存放",
        instruction_en="Keep away from fire · Store separately",
        base="#C9302A", deep="#8E1B16", strip="#8E1B16",
        ink_text=False, icon="flame", code="PSLABEL:FLAMMABLE",
    ),
    Label(
        key="BATTERY", cn="内含电池", en="CONTAINS BATTERY",
        instruction="锂电池 · 禁止刺穿",
        instruction_en="Lithium battery · Do not puncture",
        base="#0B7F6E", deep="#07564A", strip="#07564A",
        ink_text=False, icon="battery", code="PSLABEL:BATTERY",
    ),
    Label(
        key="LIQUID", cn="液体物品", en="LIQUID — KEEP UPRIGHT",
        instruction="防漏密封 · 请勿倒置",
        instruction_en="Leak-proof seal · Keep upright",
        base="#0B7EA8", deep="#07506B", strip="#07506B",
        ink_text=False, icon="liquid", code="PSLABEL:LIQUID",
    ),
    Label(
        key="VALUABLE", cn="贵重物品", en="VALUABLE — HIGH VALUE",
        instruction="高值货品 · 专人签收",
        instruction_en="High-value goods · Signed delivery",
        base="#6B3FA8", deep="#47257E", strip="#47257E",
        ink_text=False, icon="gem", code="PSLABEL:VALUABLE",
    ),
    Label(
        key="HEAVY", cn="重物", en="HEAVY — TEAM LIFT",
        instruction="重物搬运 · 小心承托",
        instruction_en="Heavy item · Lift with care",
        base="#8A5528", deep="#5E3717", strip="#5E3717",
        ink_text=False, icon="weight", code="PSLABEL:HEAVY",
    ),
    Label(
        key="ORIENT", cn="此面向上", en="THIS SIDE UP",
        instruction="此面向上 · 请勿倒置",
        instruction_en="This side up · Keep upright",
        base="#2F3E52", deep="#1E2A39", strip="#10151F",
        ink_text=False, icon="orient", code="PSLABEL:ORIENT", badge_ink=True,
    ),
]

# ----------------------------------------------------------------------------
# Three difficulty kits — BASIC L1 / ADVANCED L2 / MASTER L3
# The base lists above stay untouched so BASIC keeps its original filenames,
# order, geometry and 24 payloads.  Extra cards are shared by reference.
# ----------------------------------------------------------------------------
MAILER_SPEC = Spec("BAG", "软包", "MAILER", "35 × 28 × 6", "1.2", "共挤气泡膜", "PSSPEC:BAG")
MEGA_SPEC = Spec("MEGA", "巨无霸托盘箱", "MEGA PALLET", "100 × 80 × 70", "40", "蜂窝板 + 托盘 + 缠绕膜", "PSSPEC:MEGA")
DOC_SPEC = Spec("DOC", "文件封", "DOCUMENT MAILER", "40 × 30 × 4", "1.0", "牛皮纸气泡信封", "PSSPEC:DOC")
CRATE_SPEC = Spec("CRATE", "加固木箱", "WOODEN CRATE", "70 × 50 × 40", "32", "实木框架 + 防震内衬 + 钢带", "PSSPEC:CRATE")
ALL_SPECS = {s.letter: s for s in SPECS + [MAILER_SPEC, MEGA_SPEC, DOC_SPEC, CRATE_SPEC]}

EXTRA_LABELS = [
    Label(
        key="COLD", cn="冷藏保鲜", en="KEEP REFRIGERATED",
        instruction="冷藏保鲜 · 全程冷链",
        instruction_en="Keep refrigerated · Cold chain",
        base="#1E8CC9", deep="#13608C", strip="#0F4F75",
        ink_text=False, icon="cold", code="PSLABEL:COLD",
    ),
    Label(
        key="DRY", cn="防潮保存", en="KEEP DRY",
        instruction="防潮保存 · 远离潮湿",
        instruction_en="Keep dry · Away from moisture",
        base="#2F6294", deep="#1D4368", strip="#173754",
        ink_text=False, icon="dry", code="PSLABEL:DRY",
    ),
    Label(
        key="NOSTACK", cn="禁止堆叠", en="DO NOT STACK",
        instruction="禁止堆叠 · 请勿重压",
        instruction_en="Do not stack · Do not crush",
        base="#D26A0B", deep="#8E4305", strip="#7A3904",
        ink_text=False, icon="nostack", code="PSLABEL:NOSTACK",
    ),
    Label(
        key="PRIORITY", cn="优先派送", en="PRIORITY",
        instruction="优先派送 · 加急处理",
        instruction_en="Priority delivery · Expedite",
        base="#7C3AED", deep="#5220B8", strip="#4719A6",
        ink_text=False, icon="priority", code="PSLABEL:PRIORITY",
    ),
    Label(
        key="SIGN", cn="需签收", en="SIGNATURE REQUIRED",
        instruction="当面签收 · 核验身份",
        instruction_en="Sign on delivery · Verify identity",
        base="#A63D7E", deep="#732957", strip="#63224B",
        ink_text=False, icon="sign", code="PSLABEL:SIGN",
    ),
    Label(
        key="SECURITY", cn="防拆封", en="TAMPER EVIDENT",
        instruction="防拆封条 · 破损拒收",
        instruction_en="Tamper-evident seal · Reject if broken",
        base="#A61C2C", deep="#6E0F1C", strip="#5A0B16",
        ink_text=False, icon="shield_lock", code="PSLABEL:SECURITY",
    ),
    Label(
        key="SHOCK", cn="防震", en="SHOCK SENSITIVE",
        instruction="防震防摔 · 轻拿轻放",
        instruction_en="Shock sensitive · Handle with care",
        base="#D99A1C", deep="#7A5006", strip="#6B4505",
        ink_text=True, icon="shock", code="PSLABEL:SHOCK",
    ),
    Label(
        key="INSURE", cn="保价件", en="INSURED",
        instruction="保价运输 · 小心轻放",
        instruction_en="Insured parcel · Handle with care",
        base="#1F8A4C", deep="#136033", strip="#0F5029",
        ink_text=False, icon="shield_check", code="PSLABEL:INSURE",
    ),
]
ALL_LABELS = {l.key: l for l in LABELS + EXTRA_LABELS}


@dataclass(frozen=True)
class Kit:
    key: str
    level: str
    cn: str               # 基础物料包 / 进阶物料包 / 大师物料包
    en: str               # BASIC KIT / ADVANCED KIT / MASTER KIT
    spec_keys: tuple
    label_keys: tuple

    @property
    def specs(self):
        return [ALL_SPECS[k] for k in self.spec_keys]

    @property
    def labels(self):
        return [ALL_LABELS[k] for k in self.label_keys]

    @property
    def total_codes(self) -> int:
        return len(self.spec_keys) + len(self.label_keys) + len(DIGITS)

    def filenames(self) -> dict:
        if self.key == "basic":
            return {
                "specs": "packaging-specs.pdf",
                "labels": "labels.pdf",
                "numeric": "numeric-cards.pdf",
                "all": "all-in-one.pdf",
                "specs_png": "preview-specs.png",
                "labels_png": "preview-labels.png",
                "numeric_png": "preview-numeric.png",
            }
        p = self.key
        return {
            "specs": f"{p}-packaging-specs.pdf",
            "labels": f"{p}-labels.pdf",
            "numeric": f"{p}-numeric-cards.pdf",
            "all": f"{p}-all-in-one.pdf",
            "specs_png": f"preview-{p}-specs.png",
            "labels_png": f"preview-{p}-labels.png",
            "numeric_png": f"preview-{p}-numeric.png",
        }


KITS = [
    Kit(
        "basic", "L1", "基础物料包", "BASIC KIT",
        ("XS", "S", "M", "L", "XL", "XXL"),
        ("ELEC", "FRAGILE", "FLAMMABLE", "BATTERY", "LIQUID", "VALUABLE", "HEAVY", "ORIENT"),
    ),
    Kit(
        "advanced", "L2", "进阶物料包", "ADVANCED KIT",
        ("XS", "S", "BAG", "M", "L", "XL", "XXL", "MEGA"),
        ("ELEC", "FRAGILE", "FLAMMABLE", "BATTERY", "LIQUID", "VALUABLE", "HEAVY", "ORIENT",
         "COLD", "DRY", "NOSTACK", "PRIORITY"),
    ),
    Kit(
        "master", "L3", "大师物料包", "MASTER KIT",
        ("XS", "S", "BAG", "M", "DOC", "L", "XL", "XXL", "CRATE", "MEGA"),
        ("ELEC", "FRAGILE", "FLAMMABLE", "BATTERY", "LIQUID", "VALUABLE", "HEAVY", "ORIENT",
         "COLD", "DRY", "NOSTACK", "PRIORITY", "SIGN", "SECURITY", "SHOCK", "INSURE"),
    ),
]
KIT_BY_KEY = {k.key: k for k in KITS}


def spec_grid(kit: Kit):
    """(gap_y, card_h, layout) for the kit's spec sheet (always 2 columns)."""
    if kit.key == "advanced":
        gap = 5.0
        return gap, (PAGE_H - 2 * MARGIN - 3 * gap) / 4.0, "ledger"
    if kit.key == "master":
        gap = 4.0
        return gap, (PAGE_H - 2 * MARGIN - 4 * gap) / 5.0, "ledger_m"
    return SPEC_GAP_Y, SPEC_H, "stacked"


def label_grid(kit: Kit):
    """(gap_y, card_h, layout) for the kit's label sheet (always 2 columns)."""
    if kit.key == "advanced":
        gap = 4.0
        return gap, (PAGE_H - 2 * MARGIN - 5 * gap) / 6.0, "compact"
    if kit.key == "master":
        gap = 3.2
        return gap, (PAGE_H - 2 * MARGIN - 7 * gap) / 8.0, "slim"
    return LABEL_GAP_Y, LABEL_H, "full"


DIGITS = list(range(10))
DIGIT_CODES = [f"PSNUM:{d}" for d in DIGITS]

SPEC_CODES = [s.code for s in SPECS]
LABEL_CODES = [l.code for l in LABELS]

# Page geometry (mm) — every card grid keeps >= 10 mm page margins
MARGIN = 10.0
GAP_X = 5.0
SPEC_GAP_Y = 6.0
SPEC_W = (PAGE_W - 2 * MARGIN - GAP_X) / 2                 # 92.5
SPEC_H = (PAGE_H - 2 * MARGIN - 2 * SPEC_GAP_Y) / 3        # 88.333 (2 cols x 3 rows)
LABEL_GAP_Y = 4.0
LABEL_W = SPEC_W                                           # 92.5
LABEL_H = (PAGE_H - 2 * MARGIN - 3 * LABEL_GAP_Y) / 4      # 66.25 (2 cols x 4 rows)
NUM_GAP_X = 5.0
NUM_GAP_Y = 4.0
NUM_W = (PAGE_W - 2 * MARGIN - NUM_GAP_X) / 2         # 92.5
NUM_H = (PAGE_H - 2 * MARGIN - 4 * NUM_GAP_Y) / 5     # 52.2

# Barcode geometry (mm)
BC_BAND_W = 84.5      # includes 10-module quiet zones on both sides
BC_BAR_H = 15.0       # spec cards; label cards use LABEL_BC_BAR_H
BC_QUIET = 10         # modules each side
NUM_BC_BAND_W = 66.0  # includes quiet zones (56 mm bars + 2 x 10 modules)
NUM_BC_BAR_H = 16.0
NUM_BC_TOP = 19.4
NUM_BC_QUIET = 10


# ----------------------------------------------------------------------------
# Code 128-B encoder
# ----------------------------------------------------------------------------
_WIDTHS = {"a": 1, "b": 2, "c": 3, "d": 4}


def code128b_runs(value: str) -> list[tuple[bool, int]]:
    """Return [(is_bar, modules), ...] for a Code 128-B symbol (start B, checksum, stop)."""
    for ch in value:
        if not (32 <= ord(ch) <= 126):
            raise ValueError(f"Code 128-B only handles printable ASCII, got {ch!r}")
    codes = [104] + [ord(ch) - 32 for ch in value]
    checksum = (codes[0] + sum(i * c for i, c in enumerate(codes[1:], start=1))) % 103
    codes += [checksum, 106]
    runs: list[tuple[bool, int]] = []
    for code in codes:
        pattern = CODE128_PATTERNS[code]
        symbol_width = 0
        for i, token in enumerate(pattern):
            width = _WIDTHS[token.lower()]
            symbol_width += width
            is_bar = token.isupper()
            if is_bar != (i % 2 == 0):
                raise AssertionError("Code 128 pattern must alternate bar/space")
            runs.append((is_bar, width))
        expected = 13 if code == 106 else 11
        if symbol_width != expected:
            raise AssertionError(f"Code 128 pattern {code} width {symbol_width} != {expected}")
    return runs


def code128b_modules(value: str) -> int:
    return sum(w for _, w in code128b_runs(value))


# ----------------------------------------------------------------------------
# Low-level drawing helpers (all coordinates in mm from the page top-left)
# ----------------------------------------------------------------------------
def Y(y_mm: float) -> float:
    return (PAGE_H - y_mm) * U


def text_width(s: str, font: str, size: float, tracking_pt: float = 0.0) -> float:
    """Visual advance in points (tracking between glyphs only)."""
    if not s:
        return 0.0
    return pdfmetrics.stringWidth(s, font, size) + tracking_pt * (len(s) - 1)


def text(c, x, y, s, font, size, color, align="left", tracking=0.0, alpha=1.0):
    """Draw one run of text. x/y in mm from the top-left; y is the baseline."""
    w_pt = text_width(s, font, size, tracking)
    px = x * U
    if align == "center":
        px -= w_pt / 2.0
    elif align == "right":
        px -= w_pt
    c.saveState()
    t = c.beginText(px, Y(y))
    t.setFont(font, size)
    t.setFillColor(color, alpha if alpha < 1.0 else None)
    if tracking:
        t.setCharSpace(tracking)
    t.textOut(s)
    c.drawText(t)
    c.restoreState()
    return w_pt / U


def _norm_parts(parts):
    out = []
    for p in parts:
        if len(p) == 4:
            out.append((p[0], p[1], p[2], p[3], 0.0, 1.0))
        elif len(p) == 5:
            out.append((p[0], p[1], p[2], p[3], p[4], 1.0))
        else:
            out.append((p[0], p[1], p[2], p[3], p[4], p[5]))
    return out


def rich_line(c, x, y, parts, align="left", gap=0.0):
    """Draw several styled runs on one baseline; returns total width in mm."""
    norm = _norm_parts(parts)
    widths = [text_width(p[0], p[1], p[2], p[4]) for p in norm]
    total_pt = sum(widths) + gap * U * max(0, len(norm) - 1)
    total_mm = total_pt / U
    cur = x * U
    if align == "center":
        cur -= total_pt / 2.0
    elif align == "right":
        cur -= total_pt
    for p, w_pt in zip(norm, widths):
        text(c, cur / U, y, p[0], p[1], p[2], p[3], align="left", tracking=p[4], alpha=p[5])
        cur += w_pt + gap * U
    return total_mm


def rich_width(parts, gap=0.0) -> float:
    """Total width in mm of a rich_line() run list, without drawing it."""
    norm = _norm_parts(parts)
    total_pt = sum(text_width(p[0], p[1], p[2], p[4]) for p in norm) + gap * U * max(0, len(norm) - 1)
    return total_pt / U


def rect(c, x, y, w, h, fill=None, stroke=None, lw=0.5, r=0.0, alpha=1.0,
         stroke_alpha=1.0, dash=None):
    c.saveState()
    if fill is not None:
        c.setFillColor(fill)
        if alpha < 1.0:
            c.setFillAlpha(alpha)
    if stroke is not None:
        c.setStrokeColor(stroke)
        c.setLineWidth(lw)
        if stroke_alpha < 1.0:
            c.setStrokeAlpha(stroke_alpha)
        if dash:
            c.setDash(list(dash))
    if r > 0:
        c.roundRect(x * U, Y(y + h), w * U, h * U, r * U,
                    stroke=1 if stroke is not None else 0,
                    fill=1 if fill is not None else 0)
    else:
        c.rect(x * U, Y(y + h), w * U, h * U,
               stroke=1 if stroke is not None else 0,
               fill=1 if fill is not None else 0)
    c.restoreState()


def line(c, x1, y1, x2, y2, color, lw=0.5, alpha=1.0, dash=None, cap=0):
    c.saveState()
    c.setStrokeColor(color)
    c.setLineWidth(lw)
    c.setLineCap(cap)
    if alpha < 1.0:
        c.setStrokeAlpha(alpha)
    if dash:
        c.setDash(list(dash))
    c.line(x1 * U, Y(y1), x2 * U, Y(y2))
    c.restoreState()


def circle(c, cx, cy, r, fill=None, stroke=None, lw=0.6, fill_alpha=1.0, stroke_alpha=1.0):
    c.saveState()
    if fill is not None:
        c.setFillColor(fill)
        if fill_alpha < 1.0:
            c.setFillAlpha(fill_alpha)
    if stroke is not None:
        c.setStrokeColor(stroke)
        c.setLineWidth(lw)
        if stroke_alpha < 1.0:
            c.setStrokeAlpha(stroke_alpha)
    c.circle(cx * U, Y(cy), r * U,
             stroke=1 if stroke is not None else 0,
             fill=1 if fill is not None else 0)
    c.restoreState()


def _pt(cx, cy):
    return (cx * U, Y(cy))


# ----------------------------------------------------------------------------
# Barcode drawing (black on pure white, explicit quiet zones)
# ----------------------------------------------------------------------------
def draw_code128(c, band_x, top_y, band_w, bar_h, value, quiet_modules=BC_QUIET, color=CODE_INK):
    """Draw a Code 128-B barcode inside a band of width band_w (incl. quiet zones)."""
    runs = code128b_runs(value)
    total_modules = sum(w for _, w in runs) + 2 * quiet_modules
    module = band_w / total_modules          # mm per module
    x = band_x + quiet_modules * module
    for is_bar, width in runs:
        if is_bar:
            rect(c, x, top_y, width * module, bar_h, fill=color)
        x += width * module
    bars_right = x
    return {
        "value": value,
        "modules": total_modules,
        "module_mm": round(module, 4),
        "band_mm": [round(band_x, 2), round(band_x + band_w, 2)],
        "bars_mm": [round(band_x + quiet_modules * module, 2), round(bars_right, 2)],
        "quiet_zone_mm": round(quiet_modules * module, 2),
        "bar_height_mm": bar_h,
    }


# ----------------------------------------------------------------------------
# Vector pictograms (drawn with reportlab paths; no emoji, no bitmap)
# ----------------------------------------------------------------------------
def _polygon(c, pts, fill, stroke=None, lw=0.0):
    p = c.beginPath()
    for i, (dx, dy) in enumerate(pts):
        X, YY = _pt(dx, dy)
        if i == 0:
            p.moveTo(X, YY)
        else:
            p.lineTo(X, YY)
    p.close()
    c.saveState()
    c.setFillColor(fill)
    if stroke is not None:
        c.setStrokeColor(stroke)
        c.setLineWidth(lw)
        c.setLineJoin(1)
    c.drawPath(p, fill=1, stroke=1 if stroke is not None else 0)
    c.restoreState()


def icon_elec(c, cx, cy, col, badge_bg):
    """Microchip with a lightning bolt — electronics."""
    c.saveState()
    c.setFillColor(col)
    # pins (drawn first; chip body covers their inner ends)
    for off in (-2.7, 0.0, 2.7):
        rect(c, cx + off - 0.55, cy - 6.8, 1.10, 3.2, fill=col)
        rect(c, cx + off - 0.55, cy + 3.6, 1.10, 3.2, fill=col)
        rect(c, cx - 6.8, cy + off - 0.55, 3.2, 1.10, fill=col)
        rect(c, cx + 3.6, cy + off - 0.55, 3.2, 1.10, fill=col)
    # chip body
    rect(c, cx - 4.4, cy - 4.4, 8.8, 8.8, fill=badge_bg, stroke=col, lw=1.0 * U, r=1.7)
    # bolt
    bolt = [(1.05, -3.35), (-2.15, 0.35), (-0.38, 0.35), (-0.95, 3.35),
            (2.15, -0.35), (0.38, -0.35)]
    _polygon(c, [(cx + dx, cy + dy) for dx, dy in bolt], col)
    c.restoreState()


def icon_fragile(c, cx, cy, col, badge_bg):
    """Cracked wine glass — fragile / handle with care."""
    c.saveState()
    c.setFillColor(col)
    # bowl
    p = c.beginPath()
    p.moveTo(*_pt(cx - 3.45, cy - 4.75))
    p.lineTo(*_pt(cx + 3.45, cy - 4.75))
    p.curveTo(*_pt(cx + 3.45, cy - 2.25), *_pt(cx + 2.15, cy - 0.35), *_pt(cx + 0.55, cy + 0.28))
    p.lineTo(*_pt(cx - 0.55, cy + 0.28))
    p.curveTo(*_pt(cx - 2.15, cy - 0.35), *_pt(cx - 3.45, cy - 2.25), *_pt(cx - 3.45, cy - 4.75))
    p.close()
    c.drawPath(p, fill=1, stroke=0)
    # stem + foot
    rect(c, cx - 0.52, cy + 0.20, 1.04, 3.42, fill=col)
    rect(c, cx - 3.15, cy + 3.50, 6.30, 1.18, fill=col, r=0.58)
    # crack (cut out in badge background colour)
    c.setStrokeColor(badge_bg)
    c.setLineWidth(0.62 * U)
    c.setLineJoin(0)
    c.setLineCap(0)
    pc = c.beginPath()
    pc.moveTo(*_pt(cx + 1.45, cy - 4.75))
    pc.lineTo(*_pt(cx + 0.55, cy - 3.15))
    pc.lineTo(*_pt(cx + 1.70, cy - 2.40))
    pc.lineTo(*_pt(cx + 0.85, cy - 1.15))
    c.drawPath(pc, stroke=1, fill=0)
    c.restoreState()


def icon_flame(c, cx, cy, col, badge_bg):
    """Two-tone flame — flammable."""
    c.saveState()
    p = c.beginPath()
    p.moveTo(*_pt(cx + 0.95, cy - 5.05))
    p.curveTo(*_pt(cx + 0.05, cy - 3.20), *_pt(cx + 3.95, cy - 1.95), *_pt(cx + 3.95, cy + 1.00))
    p.curveTo(*_pt(cx + 3.95, cy + 3.20), *_pt(cx + 2.25, cy + 4.75), *_pt(cx + 0.00, cy + 4.75))
    p.curveTo(*_pt(cx - 2.25, cy + 4.75), *_pt(cx - 3.95, cy + 3.20), *_pt(cx - 3.95, cy + 1.00))
    p.curveTo(*_pt(cx - 3.95, cy - 0.95), *_pt(cx - 2.75, cy - 1.90), *_pt(cx - 2.05, cy - 2.95))
    p.curveTo(*_pt(cx - 1.92, cy - 1.72), *_pt(cx - 1.30, cy - 1.02), *_pt(cx - 0.50, cy - 0.82))
    p.curveTo(*_pt(cx - 0.92, cy - 2.42), *_pt(cx - 0.08, cy - 3.82), *_pt(cx + 0.95, cy - 5.05))
    p.close()
    c.setFillColor(col)
    c.drawPath(p, fill=1, stroke=0)
    # inner ember
    p2 = c.beginPath()
    p2.moveTo(*_pt(cx + 0.18, cy - 1.35))
    p2.curveTo(*_pt(cx - 0.32, cy - 0.45), *_pt(cx + 1.72, cy + 0.25), *_pt(cx + 1.72, cy + 1.80))
    p2.curveTo(*_pt(cx + 1.72, cy + 2.92), *_pt(cx + 0.90, cy + 3.62), *_pt(cx + 0.08, cy + 3.62))
    p2.curveTo(*_pt(cx - 0.90, cy + 3.62), *_pt(cx - 1.72, cy + 2.82), *_pt(cx - 1.72, cy + 1.80))
    p2.curveTo(*_pt(cx - 1.72, cy + 0.82), *_pt(cx - 0.58, cy + 0.32), *_pt(cx + 0.18, cy - 1.35))
    p2.close()
    c.setFillColor(AMBER)
    c.drawPath(p2, fill=1, stroke=0)
    c.restoreState()


def icon_battery(c, cx, cy, col, badge_bg):
    """Battery cell with charge bars — contains battery."""
    bx = cx - 0.35   # optical centring (terminal adds width on the right)
    c.saveState()
    # body outline
    rect(c, bx - 5.4, cy - 3.6, 9.6, 7.2, stroke=col, lw=1.05 * U, r=1.6)
    # terminal
    rect(c, bx + 4.5, cy - 1.7, 1.65, 3.4, fill=col, r=0.55)
    # charge bars
    for off in (-3.55, -1.70, 0.15):
        rect(c, bx + off, cy - 2.05, 1.35, 4.10, fill=col, r=0.34)
    c.restoreState()


def icon_liquid(c, cx, cy, col, badge_bg):
    """Droplet with a wave cut and a glint — liquid goods."""
    c.saveState()
    p = c.beginPath()
    p.moveTo(*_pt(cx, cy - 6.05))
    p.curveTo(*_pt(cx + 0.75, cy - 4.25), *_pt(cx + 4.45, cy - 1.05), *_pt(cx + 4.45, cy + 1.35))
    p.curveTo(*_pt(cx + 4.45, cy + 3.85), *_pt(cx + 2.45, cy + 5.55), *_pt(cx, cy + 5.55))
    p.curveTo(*_pt(cx - 2.45, cy + 5.55), *_pt(cx - 4.45, cy + 3.85), *_pt(cx - 4.45, cy + 1.35))
    p.curveTo(*_pt(cx - 4.45, cy - 1.05), *_pt(cx - 0.75, cy - 4.25), *_pt(cx, cy - 6.05))
    p.close()
    c.setFillColor(col)
    c.drawPath(p, fill=1, stroke=0)
    # wave cut-out across the lower belly (badge background colour)
    c.setStrokeColor(badge_bg)
    c.setLineWidth(0.88 * U)
    c.setLineCap(1)
    pw = c.beginPath()
    pw.moveTo(*_pt(cx - 4.9, cy + 1.80))
    pw.curveTo(*_pt(cx - 2.85, cy + 2.55), *_pt(cx - 2.35, cy + 0.75), *_pt(cx - 0.55, cy + 1.60))
    pw.curveTo(*_pt(cx + 1.25, cy + 2.45), *_pt(cx + 2.65, cy + 0.85), *_pt(cx + 4.9, cy + 1.70))
    c.drawPath(pw, stroke=1, fill=0)
    # small glint
    pg = c.beginPath()
    pg.moveTo(*_pt(cx - 2.05, cy - 0.95))
    pg.curveTo(*_pt(cx - 2.60, cy - 0.15), *_pt(cx - 2.60, cy + 0.45), *_pt(cx - 2.30, cy + 0.95))
    c.drawPath(pg, stroke=1, fill=0)
    c.restoreState()


def icon_gem(c, cx, cy, col, badge_bg):
    """Faceted gem — high-value goods."""
    c.saveState()
    top_y, girdle_y = cy - 4.55, cy - 1.35
    _polygon(c, [(cx - 5.55, girdle_y), (cx - 3.45, top_y), (cx + 3.45, top_y),
                 (cx + 5.55, girdle_y), (cx, cy + 5.9)], col)
    # facet cuts in badge background colour
    c.setStrokeColor(badge_bg)
    c.setLineWidth(0.72 * U)
    c.setLineJoin(0)
    c.setLineCap(0)
    pf = c.beginPath()
    pf.moveTo(*_pt(cx - 5.6, girdle_y))
    pf.lineTo(*_pt(cx + 5.6, girdle_y))
    pf.moveTo(*_pt(cx - 3.45, top_y))
    pf.lineTo(*_pt(cx - 2.15, girdle_y))
    pf.lineTo(*_pt(cx, cy + 5.9))
    pf.moveTo(*_pt(cx + 3.45, top_y))
    pf.lineTo(*_pt(cx + 2.15, girdle_y))
    pf.lineTo(*_pt(cx, cy + 5.9))
    c.drawPath(pf, stroke=1, fill=0)
    c.restoreState()


def icon_weight(c, cx, cy, col, badge_bg):
    """Kettlebell weight — heavy cargo."""
    c.saveState()
    c.setStrokeColor(col)
    c.setLineCap(1)
    c.setLineWidth(1.55 * U)
    ph = c.beginPath()
    ph.moveTo(*_pt(cx - 2.55, cy - 1.55))
    ph.curveTo(*_pt(cx - 3.20, cy - 6.95), *_pt(cx + 3.20, cy - 6.95), *_pt(cx + 2.55, cy - 1.55))
    c.drawPath(ph, stroke=1, fill=0)
    c.setFillColor(col)
    c.circle(cx * U, Y(cy + 1.55), 4.55 * U, stroke=0, fill=1)
    rect(c, cx - 2.75, cy + 4.9, 5.5, 1.35, fill=col, r=0.6)
    # shine arc cut
    c.setStrokeColor(badge_bg)
    c.setLineCap(1)
    c.setLineWidth(0.8 * U)
    pa = c.beginPath()
    pa.moveTo(*_pt(cx - 2.75, cy + 2.6))
    pa.curveTo(*_pt(cx - 2.95, cy + 1.5), *_pt(cx - 2.45, cy + 0.55), *_pt(cx - 1.65, cy - 0.05))
    c.drawPath(pa, stroke=1, fill=0)
    c.restoreState()


def icon_orient(c, cx, cy, col, badge_bg):
    """Two bold up arrows over a base line — this side up."""
    c.saveState()
    c.setFillColor(col)
    for dx in (-2.35, 2.35):
        _polygon(c, [(cx + dx, cy - 5.35), (cx + dx - 2.1, cy - 2.25), (cx + dx + 2.1, cy - 2.25)], col)
        rect(c, cx + dx - 0.98, cy - 2.35, 1.96, 7.1, fill=col, r=0.25)
    rect(c, cx - 5.05, cy + 5.05, 10.1, 1.25, fill=col, r=0.62)
    c.restoreState()


def icon_cold(c, cx, cy, col, badge_bg):
    """Six-armed snowflake — keep refrigerated."""
    import math
    c.saveState()
    c.setStrokeColor(col)
    c.setLineCap(1)
    c.setLineJoin(1)
    c.setLineWidth(1.02 * U)
    for k in range(6):
        a = math.radians(60 * k + 90)
        dx, dy = math.cos(a), math.sin(a)
        p = c.beginPath()
        p.moveTo(*_pt(cx + dx * 0.95, cy + dy * 0.95))
        p.lineTo(*_pt(cx + dx * 5.85, cy + dy * 5.85))
        for d in (3.1, 4.4):
            for s in (-1, 1):
                b = a + s * math.radians(52)
                p.moveTo(*_pt(cx + dx * d, cy + dy * d))
                p.lineTo(*_pt(cx + dx * d + math.cos(b) * 1.75, cy + dy * d + math.sin(b) * 1.75))
        c.drawPath(p, stroke=1, fill=0)
    c.setFillColor(col)
    c.circle(cx * U, Y(cy), 1.05 * U, stroke=0, fill=1)
    c.restoreState()


def icon_dry(c, cx, cy, col, badge_bg):
    """Umbrella with raindrops — keep dry."""
    c.saveState()
    p = c.beginPath()
    p.moveTo(*_pt(cx - 5.45, cy - 0.35))
    p.curveTo(*_pt(cx - 5.2, cy - 4.0), *_pt(cx - 2.8, cy - 6.15), *_pt(cx, cy - 6.15))
    p.curveTo(*_pt(cx + 2.8, cy - 6.15), *_pt(cx + 5.2, cy - 4.0), *_pt(cx + 5.45, cy - 0.35))
    p.curveTo(*_pt(cx + 4.35, cy + 0.65), *_pt(cx + 2.75, cy + 0.65), *_pt(cx + 1.82, cy - 0.35))
    p.curveTo(*_pt(cx + 0.9, cy + 0.65), *_pt(cx - 0.9, cy + 0.65), *_pt(cx - 1.82, cy - 0.35))
    p.curveTo(*_pt(cx - 2.75, cy + 0.65), *_pt(cx - 4.35, cy + 0.65), *_pt(cx - 5.45, cy - 0.35))
    p.close()
    c.setFillColor(col)
    c.drawPath(p, fill=1, stroke=0)
    # ribs cut out
    c.setStrokeColor(badge_bg)
    c.setLineWidth(0.62 * U)
    c.setLineCap(1)
    pr = c.beginPath()
    pr.moveTo(*_pt(cx - 1.82, cy - 0.45))
    pr.curveTo(*_pt(cx - 1.7, cy - 2.4), *_pt(cx - 1.0, cy - 4.3), *_pt(cx, cy - 6.0))
    pr.moveTo(*_pt(cx + 1.82, cy - 0.45))
    pr.curveTo(*_pt(cx + 1.7, cy - 2.4), *_pt(cx + 1.0, cy - 4.3), *_pt(cx, cy - 6.0))
    c.drawPath(pr, stroke=1, fill=0)
    # shaft + hooked handle
    c.setStrokeColor(col)
    c.setLineWidth(1.12 * U)
    c.setLineCap(1)
    c.setLineJoin(1)
    ps = c.beginPath()
    ps.moveTo(*_pt(cx, cy - 0.9))
    ps.lineTo(*_pt(cx, cy + 3.9))
    ps.curveTo(*_pt(cx, cy + 5.75), *_pt(cx + 2.75, cy + 5.75), *_pt(cx + 2.75, cy + 3.95))
    c.drawPath(ps, stroke=1, fill=0)
    # two small raindrops on the right
    for (dx, dy, r) in ((4.25, 2.1, 0.78), (5.0, 4.0, 0.62)):
        pd = c.beginPath()
        pd.moveTo(*_pt(cx + dx, cy + dy - r * 1.65))
        pd.curveTo(*_pt(cx + dx + r * 1.25, cy + dy - r * 0.1), *_pt(cx + dx + r * 1.05, cy + dy + r * 0.95), *_pt(cx + dx, cy + dy + r * 0.95))
        pd.curveTo(*_pt(cx + dx - r * 1.05, cy + dy + r * 0.95), *_pt(cx + dx - r * 1.25, cy + dy - r * 0.1), *_pt(cx + dx, cy + dy - r * 1.65))
        pd.close()
        c.setFillColor(col)
        c.drawPath(pd, fill=1, stroke=0)
    c.restoreState()


def icon_nostack(c, cx, cy, col, badge_bg):
    """Prohibition ring and slash over two stacked parcels — do not stack."""
    c.saveState()
    rect(c, cx - 3.35, cy + 0.35, 6.7, 2.55, fill=col, r=0.5)
    rect(c, cx - 2.45, cy - 3.05, 4.9, 2.45, fill=col, r=0.5)
    rect(c, cx - 0.5, cy - 3.05, 1.0, 0.95, fill=badge_bg)
    line(c, cx - 4.15, cy + 4.15, cx + 4.15, cy - 4.15, badge_bg, lw=2.35 * U, cap=1)
    circle(c, cx, cy, 5.55, stroke=col, lw=1.0 * U)
    line(c, cx - 3.92, cy + 3.92, cx + 3.92, cy - 3.92, col, lw=0.98 * U, cap=1)
    c.restoreState()


def icon_priority(c, cx, cy, col, badge_bg):
    """Bold lightning bolt with speed dashes — priority / express."""
    c.saveState()
    bolt = [(1.45, -5.75), (-2.75, 0.30), (-0.42, 0.30), (-1.35, 5.75), (2.85, -0.45), (0.45, -0.45)]
    _polygon(c, [(cx + dx, cy + dy) for dx, dy in bolt], col)
    for (dx, dy, w2) in ((-5.75, -2.55, 1.85), (-5.95, 0.0, 2.05), (-5.75, 2.55, 1.6)):
        rect(c, cx + dx, cy + dy - 0.44, w2, 0.88, fill=col, r=0.44)
    c.restoreState()


def icon_sign(c, cx, cy, col, badge_bg):
    """Fountain pen over a handwritten signature line — signature required."""
    c.saveState()
    # signature swash
    c.setStrokeColor(col)
    c.setLineWidth(1.15 * U)
    c.setLineCap(1)
    c.setLineJoin(1)
    ps = c.beginPath()
    ps.moveTo(*_pt(cx - 5.35, cy + 3.9))
    ps.curveTo(*_pt(cx - 4.6, cy + 1.1), *_pt(cx - 3.35, cy + 0.7), *_pt(cx - 2.85, cy + 2.55))
    ps.curveTo(*_pt(cx - 2.45, cy + 4.1), *_pt(cx - 1.65, cy + 4.25), *_pt(cx - 1.15, cy + 2.35))
    ps.curveTo(*_pt(cx - 0.65, cy + 0.35), *_pt(cx - 0.05, cy - 0.15), *_pt(cx + 0.45, cy + 1.85))
    ps.curveTo(*_pt(cx + 0.85, cy + 3.45), *_pt(cx + 1.55, cy + 4.35), *_pt(cx + 2.25, cy + 3.0))
    ps.curveTo(*_pt(cx + 2.75, cy + 2.0), *_pt(cx + 3.5, cy + 2.55), *_pt(cx + 4.15, cy + 3.55))
    c.drawPath(ps, stroke=1, fill=0)
    c.setLineWidth(0.85 * U)
    pu = c.beginPath()
    pu.moveTo(*_pt(cx - 5.45, cy + 5.2))
    pu.lineTo(*_pt(cx + 5.45, cy + 5.2))
    c.drawPath(pu, stroke=1, fill=0)
    # slanted pen: nib triangle + faceted body, pointing down-left
    tx, ty = cx - 1.0, cy - 0.15
    dx, dy = 0.64, -0.768
    px, py = -dy, dx

    def pt(d, w):
        return (tx + dx * d + px * w, ty + dy * d + py * w)

    _polygon(c, [pt(0, 0), pt(2.0, 1.22), pt(2.0, -1.22)], col)
    _polygon(c, [pt(2.0, 1.22), pt(6.55, 1.22), pt(6.55, -1.22), pt(2.0, -1.22)], col)
    line(c, *pt(2.0, 1.38), *pt(2.0, -1.38), badge_bg, lw=0.8 * U)
    line(c, *pt(5.5, 1.38), *pt(5.5, -1.38), badge_bg, lw=0.8 * U)
    c.restoreState()


def _shield_outline(c, cx, cy):
    p = c.beginPath()
    p.moveTo(*_pt(cx, cy - 5.85))
    p.lineTo(*_pt(cx + 4.95, cy - 4.15))
    p.lineTo(*_pt(cx + 4.95, cy - 0.55))
    p.curveTo(*_pt(cx + 4.95, cy + 2.75), *_pt(cx + 2.75, cy + 4.9), *_pt(cx, cy + 6.05))
    p.curveTo(*_pt(cx - 2.75, cy + 4.9), *_pt(cx - 4.95, cy + 2.75), *_pt(cx - 4.95, cy - 0.55))
    p.lineTo(*_pt(cx - 4.95, cy - 4.15))
    p.close()
    return p


def icon_shield_lock(c, cx, cy, col, badge_bg):
    """Shield with a padlock cut-out — tamper evident."""
    c.saveState()
    p = _shield_outline(c, cx, cy)
    c.setFillColor(col)
    c.drawPath(p, fill=1, stroke=0)
    # padlock shackle
    c.setStrokeColor(badge_bg)
    c.setLineWidth(1.2 * U)
    c.setLineCap(1)
    c.setLineJoin(1)
    pl = c.beginPath()
    pl.moveTo(*_pt(cx - 1.75, cy - 0.35))
    pl.lineTo(*_pt(cx - 1.75, cy - 2.05))
    pl.curveTo(*_pt(cx - 1.75, cy - 3.55), *_pt(cx + 1.75, cy - 3.55), *_pt(cx + 1.75, cy - 2.05))
    pl.lineTo(*_pt(cx + 1.75, cy - 0.35))
    c.drawPath(pl, stroke=1, fill=0)
    # padlock body
    rect(c, cx - 2.65, cy - 0.55, 5.3, 3.55, fill=badge_bg, r=0.7)
    # keyhole
    c.setFillColor(col)
    c.circle(cx * U, Y(cy + 0.95), 0.62 * U, stroke=0, fill=1)
    rect(c, cx - 0.30, cy + 1.05, 0.60, 1.25, fill=col, r=0.2)
    c.restoreState()


def icon_shock(c, cx, cy, col, badge_bg):
    """Parcel with a shock pulse cut through it and vibration arcs — shock sensitive."""
    import math
    c.saveState()
    rect(c, cx - 3.45, cy - 3.45, 6.9, 6.9, fill=col, r=1.15)
    # pulse cut through the parcel (extends onto the badge background, invisible there)
    c.setStrokeColor(badge_bg)
    c.setLineWidth(1.35 * U)
    c.setLineCap(1)
    c.setLineJoin(1)
    pts = [(-4.6, 0.55), (-2.35, 0.55), (-1.25, -2.25), (0.35, 2.35), (1.55, 0.55), (4.6, 0.55)]
    pp = c.beginPath()
    pp.moveTo(*_pt(cx + pts[0][0], cy + pts[0][1]))
    for dx, dy in pts[1:]:
        pp.lineTo(*_pt(cx + dx, cy + dy))
    c.drawPath(pp, stroke=1, fill=0)
    # vibration arcs on both sides
    c.setStrokeColor(col)
    c.setLineWidth(1.05 * U)
    c.setLineCap(1)
    for sgn in (-1, 1):
        pa = c.beginPath()
        pa.moveTo(*_pt(cx + sgn * 4.85, cy - 3.53))
        pa.curveTo(*_pt(cx + sgn * 6.35, cy - 1.6), *_pt(cx + sgn * 6.35, cy + 1.6), *_pt(cx + sgn * 4.85, cy + 3.53))
        c.drawPath(pa, stroke=1, fill=0)
    c.restoreState()


def icon_shield_check(c, cx, cy, col, badge_bg):
    """Shield with a check mark cut-out — insured / protected."""
    c.saveState()
    p = _shield_outline(c, cx, cy)
    c.setFillColor(col)
    c.drawPath(p, fill=1, stroke=0)
    c.setStrokeColor(badge_bg)
    c.setLineWidth(1.65 * U)
    c.setLineCap(1)
    c.setLineJoin(1)
    pk = c.beginPath()
    pk.moveTo(*_pt(cx - 2.35, cy + 0.35))
    pk.lineTo(*_pt(cx - 0.65, cy + 2.15))
    pk.lineTo(*_pt(cx + 2.65, cy - 1.85))
    c.drawPath(pk, stroke=1, fill=0)
    c.restoreState()


ICON_DRAWERS = {
    "elec": icon_elec,
    "fragile": icon_fragile,
    "flame": icon_flame,
    "battery": icon_battery,
    "liquid": icon_liquid,
    "gem": icon_gem,
    "weight": icon_weight,
    "orient": icon_orient,
    "cold": icon_cold,
    "dry": icon_dry,
    "nostack": icon_nostack,
    "priority": icon_priority,
    "sign": icon_sign,
    "shield_lock": icon_shield_lock,
    "shock": icon_shock,
    "shield_check": icon_shield_check,
}


# ----------------------------------------------------------------------------
# Cut guides
# ----------------------------------------------------------------------------
def draw_cut_edges(c, edges, lw=0.62, dash=(2.6, 2.4), alpha=0.95):
    """Draw dashed cut lines. Each edge is (x1, y1, x2, y2, color_or_None)."""
    for x1, y1, x2, y2, col in edges:
        line(c, x1, y1, x2, y2, CUT_DARK if col is None else col, lw=lw, alpha=alpha, dash=dash)


def two_tier_cut_edges(x, y, w, h, band_h, band_light, strip_h=0.0, strip_light=CUT_LIGHT):
    edges = [
        (x, y, x + w, y, band_light),                 # top edge (over band)
        (x, y, x, y + band_h, band_light),            # left edge over band
        (x + w, y, x + w, y + band_h, band_light),    # right edge over band
    ]
    yy = y + band_h
    if strip_h > 0:
        edges += [
            (x, yy, x, yy + strip_h, strip_light),
            (x + w, yy, x + w, yy + strip_h, strip_light),
        ]
        yy += strip_h
    edges += [
        (x, yy, x, y + h, None),
        (x + w, yy, x + w, y + h, None),
        (x, y + h, x + w, y + h, None),
    ]
    return edges


# ----------------------------------------------------------------------------
# Shared page furniture
# ----------------------------------------------------------------------------
def page_bg(c):
    rect(c, 0, 0, PAGE_W, PAGE_H, fill=PAPER)


def draw_gutter_caption(c, y_baseline, x1=MARGIN, x2=PAGE_W - MARGIN, size=5.2, rules=True):
    """Centred cut instruction sitting in a gutter between card rows."""
    cx = (x1 + x2) / 2.0
    total = rich_line(
        c, cx, y_baseline,
        [
            ("CUT ALONG DASHED LINE", "SegoeBold", size, FAINT, 1.55),
            ("·  沿虚线裁切", "YaHeiBold", size + 0.35, FAINT, 0.95),
        ],
        align="center", gap=1.8,
    )
    if not rules:
        return
    ly = y_baseline - 0.9
    line(c, x1, ly, cx - total / 2.0 - 4.5, ly, RULE, 0.55)
    line(c, cx + total / 2.0 + 4.5, ly, x2, ly, RULE, 0.55)


# ----------------------------------------------------------------------------
# Sheet 1 — packaging spec cards (2 x 3)
# ----------------------------------------------------------------------------
SPEC_BAND_H = 29.2
SPEC_STRIPE_H = 1.3
SPEC_FOOTER_B = 3.1        # footer baseline, mm above the card bottom
SPEC_RULE_B = 5.95         # hairline above the footer, mm above the card bottom


def draw_spec_card_basic(c, x, y, w, h, spec: Spec, idx: int, kit: Kit, n_specs: int):
    """BASIC L1 — the original editorial stacked card (2 x 3, 88.33 mm tall)."""
    band_h, stripe_h = SPEC_BAND_H, SPEC_STRIPE_H
    rect(c, x, y, w, h, fill=WHITE)
    rect(c, x, y, w, band_h, fill=INK)
    rect(c, x, y + band_h, w, stripe_h, fill=AMBER)

    # --- header band ---------------------------------------------------------
    text(c, x + 6.4, y + 4.7, f"{kit.en}  ·  {kit.level}  ·  PACKAGING SPEC", "SegoeBold", 5.3, AMBER, tracking=1.25)
    text(c, x + w - 6.4, y + 4.7, f"NO. {idx + 1:02d} / {n_specs:02d}", "Consolas", 5.7, NAVY_LINE,
         align="right", tracking=0.5)

    # large spec letter
    letter_size = 44.0 if len(spec.letter) == 1 else 38.0
    text(c, x + 6.0, y + 18.2, spec.letter, "ArialBlack", letter_size, AMBER, tracking=0.5)

    # Chinese + English name, right aligned
    text(c, x + w - 6.4, y + 16.0, spec.cn, "YaHeiBold", 22.0, WHITE, align="right", tracking=0.8)
    text(c, x + w - 6.4, y + 22.0, spec.en, "SegoeBold", 8.6, AMBER, align="right", tracking=1.8)

    # size-tier meter (one segment per spec; current tier filled in amber)
    mx, my = x + 6.5, y + 23.45
    seg_w, seg_gap, seg_h = 4.2, 1.0, 1.05
    for k in range(n_specs):
        if k <= idx:
            rect(c, mx + k * (seg_w + seg_gap), my, seg_w, seg_h, fill=AMBER)
        else:
            rect(c, mx + k * (seg_w + seg_gap), my, seg_w, seg_h, fill=WHITE, alpha=0.20)
    tier_txt = f"SIZE TIER {idx + 1:02d} / {n_specs:02d}"
    tier_x = mx + n_specs * seg_w + (n_specs - 1) * seg_gap + 2.2
    text(c, tier_x, y + 24.5, tier_txt, "SegoeSemi", 5.0, HexColor("#A7ADB9"), tracking=0.85)
    tier_end = tier_x + text_width(tier_txt, "SegoeSemi", 5.0, 0.85) / U
    en_start = x + w - 6.4 - text_width(spec.en, "SegoeBold", 8.6, 1.8) / U
    if en_start < tier_end + 1.5:
        raise ValueError(f"basic tier label collides with EN name on {spec.letter}: {en_start:.1f} < {tier_end + 1.5:.1f}")

    # --- data rows -----------------------------------------------------------
    row_label_t = 34.3
    row_value_t = 40.2
    row_step = 11.3
    mat = spec.material
    mat_size = 11.8 if len(mat) <= 8 else (11.2 if len(mat) <= 12 else 10.5)
    rows = [
        ("内径尺寸", "INNER DIMENSIONS",
         [(spec.dims, "SegoeBold", 12.6, INK, 0.3), (" cm", "Segoe", 7.2, MUTED, 0.5)]),
        ("限重", "MAX LOAD",
         [(spec.load, "SegoeBold", 12.6, INK, 0.3), (" kg", "Segoe", 7.2, MUTED, 0.5)]),
        ("材质", "MATERIAL",
         [(mat, "YaHeiBold", mat_size, INK, 0.4)]),
    ]
    for ri, (cn, en, value_parts) in enumerate(rows):
        lt = row_label_t + ri * row_step
        vt = row_value_t + ri * row_step
        rect(c, x + 7.0, y + lt - 1.55, 1.05, 1.05, fill=AMBER)
        lw_mm = text(c, x + 9.9, y + lt, cn, "YaHeiBold", 6.4, INK, tracking=0.4)
        text(c, x + 9.9 + lw_mm + 1.5, y + lt - 0.05, f"/ {en}", "SegoeSemi", 5.0, FAINT, tracking=1.0)
        rich_line(c, x + w - 6.5, y + vt, value_parts, align="right")
        if ri < len(rows) - 1:
            line(c, x + 6.9, y + vt + 2.25, x + w - 6.5, y + vt + 2.25, HAIR, lw=0.55)

    # --- barcode: large, pure white surround, no human-readable payload -----------
    band_x = x + (w - BC_BAND_W) / 2.0
    bars_bottom_b = 7.3
    draw_code128(c, band_x, y + h - bars_bottom_b - BC_BAR_H, BC_BAND_W, BC_BAR_H, spec.code,
                 quiet_modules=BC_QUIET)

    # --- footer ---------------------------------------------------------------
    line(c, x + 7.0, y + h - SPEC_RULE_B, x + w - 7.0, y + h - SPEC_RULE_B, HAIR, 0.55)
    rect(c, x + 7.0, y + h - SPEC_FOOTER_B - 1.55, 1.12, 1.12, fill=AMBER)
    text(c, x + 9.5, y + h - SPEC_FOOTER_B, f"PACKFLOW · {kit.cn} · 包装规格卡", "YaHeiBold", 5.4, INK, tracking=0.35)
    text(c, x + w - 7.0, y + h - SPEC_FOOTER_B, "Aurora Warehouse · PACKFLOW", "SegoeSemi", 5.3, MUTED,
         align="right", tracking=0.55)

    # --- dashed cut guide ------------------------------------------------------
    edges = two_tier_cut_edges(x, y, w, h, band_h=band_h + stripe_h, band_light=CUT_LIGHT)
    draw_cut_edges(c, edges)


# --- ADVANCED / MASTER: horizontal "ledger" cards ---------------------------
# Same 92.5 mm column width as BASIC, so every barcode keeps its 84.5 mm band
# (72.5 mm of bars + 10-module quiet zones each side) and the camera margin.
SPEC_LEDGER = {
    "ledger": dict(  # ADVANCED L2 — 8 cards, 2 x 4, 65.5 mm tall
        band_h=21.6, stripe_h=1.15,
        meta_b=4.05, meta_size=5.0, meta_tr=1.15, no_size=5.4,
        letter_b=15.9, letter_size=30.0, cn_b=14.2, cn_size=17.5, cn_tr=0.9,
        en_b=19.0, en_sizes=(6.8, 6.6, 6.4, 6.2, 6.0, 5.8), en_tr=1.5,
        meter_x=6.4, meter_y=18.4, seg_w=3.4, seg_gap=0.85, seg_h=1.05,
        tier_b=19.25, tier_size=4.8, tier_tr=0.8, tier_gap=2.2,
        rows=(28.3, 35.3, 42.3), marker_size=1.05,
        lab_size=6.3, lab_tr=0.4, lab_en_size=4.9, lab_en_tr=1.0, lab_en_gap=1.5,
        val_size=11.4, val_tr=0.3, unit_size=6.9, unit_tr=0.4, unit_gap=1.4,
        mat_tr=0.4, mat_sizes=(10.6, 10.2, 9.8, 9.4, 9.0, 8.6, 8.2, 7.8, 7.4),
        rule_dy=2.55,
        bar_h=14.2, bars_bottom_b=7.2,
        footer_rule_b=5.95, footer_b=3.1, foot_size=5.4, right_size=5.3, marker=1.12,
        gutter_size=4.9, gutter_dy=0.75,
    ),
    "ledger_m": dict(  # MASTER L3 — 10 cards, 2 x 5, 52.2 mm tall
        band_h=17.2, stripe_h=1.0,
        meta_b=3.65, meta_size=4.6, meta_tr=1.15, no_size=5.0,
        letter_b=13.3, letter_size=25.0, cn_b=12.0, cn_size=14.0, cn_tr=0.9,
        en_b=15.8, en_sizes=(6.0, 5.8, 5.6, 5.4, 5.2, 5.0), en_tr=1.3,
        meter_x=6.4, meter_y=14.65, seg_w=2.5, seg_gap=0.6, seg_h=0.95,
        tier_b=15.55, tier_size=4.3, tier_tr=0.8, tier_gap=2.1,
        rows=(22.4, 27.65, 32.9), marker_size=0.95,
        lab_size=5.9, lab_tr=0.35, lab_en_size=4.4, lab_en_tr=0.85, lab_en_gap=1.3,
        val_size=9.7, val_tr=0.3, unit_size=5.9, unit_tr=0.35, unit_gap=1.2,
        mat_tr=0.35, mat_sizes=(9.8, 9.4, 9.0, 8.6, 8.2, 7.8, 7.4, 7.0, 6.6),
        rule_dy=1.95,
        bar_h=11.4, bars_bottom_b=6.2,
        footer_rule_b=4.8, footer_b=2.45, foot_size=5.0, right_size=4.9, marker=1.0,
        gutter_size=4.55, gutter_dy=0.45,
    ),
}


def draw_spec_card_ledger(c, x, y, w, h, spec: Spec, idx: int, kit: Kit, n_specs: int, layout: str):
    """ADVANCED / MASTER — compact 'ledger' card: self-contained dark header
    (letter + name + tier meter), three data rows and the full-size barcode."""
    p = SPEC_LEDGER[layout]
    band_h, stripe_h = p["band_h"], p["stripe_h"]
    rect(c, x, y, w, h, fill=WHITE)
    rect(c, x, y, w, band_h, fill=INK)
    rect(c, x, y + band_h, w, stripe_h, fill=AMBER)

    rx = x + w - 6.4
    # meta row
    text(c, x + 6.2, y + p["meta_b"], f"{kit.en}  ·  {kit.level}  ·  PACKAGING SPEC",
         "SegoeBold", p["meta_size"], AMBER, tracking=p["meta_tr"])
    text(c, rx, y + p["meta_b"], f"NO. {idx + 1:02d} / {n_specs:02d}", "Consolas", p["no_size"],
         NAVY_LINE, align="right", tracking=0.45)

    # giant size letter
    text(c, x + 6.0, y + p["letter_b"], spec.letter, "ArialBlack", p["letter_size"], AMBER, tracking=0.5)

    # Chinese name + English name (right aligned, English shrinks before it can crowd)
    text(c, rx, y + p["cn_b"], spec.cn, "YaHeiBold", p["cn_size"], WHITE, align="right", tracking=p["cn_tr"])
    en_size = p["en_sizes"][-1]
    for cand in p["en_sizes"]:
        if text_width(spec.en, "SegoeBold", cand, p["en_tr"]) / U <= 33.5:
            en_size = cand
            break
    text(c, rx, y + p["en_b"], spec.en, "SegoeBold", en_size, AMBER, align="right", tracking=p["en_tr"])

    # tier meter: one segment per card, filled up to the current one
    mx, my = x + p["meter_x"], y + p["meter_y"]
    for k in range(n_specs):
        rect(c, mx + k * (p["seg_w"] + p["seg_gap"]), my, p["seg_w"], p["seg_h"],
             fill=AMBER if k <= idx else WHITE, alpha=1.0 if k <= idx else 0.20)
    tier_txt = f"SIZE TIER {idx + 1:02d} / {n_specs:02d}"
    tx = mx + n_specs * p["seg_w"] + (n_specs - 1) * p["seg_gap"] + p["tier_gap"]
    text(c, tx, y + p["tier_b"], tier_txt, "SegoeSemi", p["tier_size"], HexColor("#A7ADB9"), tracking=p["tier_tr"])
    tier_end = tx + text_width(tier_txt, "SegoeSemi", p["tier_size"], p["tier_tr"]) / U
    en_start = rx - text_width(spec.en, "SegoeBold", en_size, p["en_tr"]) / U
    if en_start < tier_end + 1.8:
        raise ValueError(f"tier label collides with EN name on {kit.key}/{spec.letter}: {en_start:.1f} < {tier_end + 1.8:.1f}")

    # data rows: label left, value right
    vx = x + w - 6.5
    rows = (("内径尺寸", "INNER DIMENSIONS"), ("限重", "MAX LOAD"), ("材质", "MATERIAL"))
    for ri, (cn, en) in enumerate(rows):
        lt = y + p["rows"][ri]
        rect(c, x + 7.0, lt - 1.55, p["marker_size"], p["marker_size"], fill=AMBER)
        lw_mm = text(c, x + 9.9, lt, cn, "YaHeiBold", p["lab_size"], INK, tracking=p["lab_tr"])
        en_label = f"/ {en}"
        text(c, x + 9.9 + lw_mm + p["lab_en_gap"], lt - 0.05, en_label, "SegoeSemi", p["lab_en_size"], FAINT,
             tracking=p["lab_en_tr"])
        label_end = x + 9.9 + lw_mm + p["lab_en_gap"] + text_width(en_label, "SegoeSemi", p["lab_en_size"], p["lab_en_tr"]) / U
        avail = vx - label_end - 3.8
        if ri == 0:
            rich_line(c, vx, lt, [(spec.dims, "SegoeBold", p["val_size"], INK, p["val_tr"]),
                                  (" cm", "Segoe", p["unit_size"], MUTED, p["unit_tr"])], align="right", gap=p["unit_gap"])
        elif ri == 1:
            rich_line(c, vx, lt, [(spec.load, "SegoeBold", p["val_size"], INK, p["val_tr"]),
                                  (" kg", "Segoe", p["unit_size"], MUTED, p["unit_tr"])], align="right", gap=p["unit_gap"])
        else:
            size = p["mat_sizes"][-1]
            for cand in p["mat_sizes"]:
                if text_width(spec.material, "YaHeiBold", cand, p["mat_tr"]) / U <= avail:
                    size = cand
                    break
            if text_width(spec.material, "YaHeiBold", size, p["mat_tr"]) / U > avail:
                raise ValueError(f"material too wide on {kit.key}/{spec.letter}: {spec.material}")
            text(c, vx, lt, spec.material, "YaHeiBold", size, INK, align="right", tracking=p["mat_tr"])
        if ri < 2:
            hy = lt + p["rule_dy"]
            line(c, x + 6.9, hy, x + w - 6.5, hy, HAIR, 0.55)

    # barcode — identical 84.5 mm band, pure white surround
    band_x = x + (w - BC_BAND_W) / 2.0
    bars_top = y + h - p["bars_bottom_b"] - p["bar_h"]
    draw_code128(c, band_x, bars_top, BC_BAND_W, p["bar_h"], spec.code, quiet_modules=BC_QUIET)

    # footer
    line(c, x + 7.0, y + h - p["footer_rule_b"], x + w - 7.0, y + h - p["footer_rule_b"], HAIR, 0.55)
    rect(c, x + 7.0, y + h - p["footer_b"] - 1.55, p["marker"], p["marker"], fill=AMBER)
    text(c, x + 9.5, y + h - p["footer_b"], f"PACKFLOW · {kit.cn} · 包装规格卡", "YaHeiBold", p["foot_size"], INK, tracking=0.35)
    text(c, x + w - 7.0, y + h - p["footer_b"], "Aurora Warehouse · PACKFLOW", "SegoeSemi", p["right_size"], MUTED,
         align="right", tracking=0.55)

    draw_cut_edges(c, two_tier_cut_edges(x, y, w, h, band_h=band_h + stripe_h, band_light=CUT_LIGHT))


def draw_specs_page(c, kit=None):
    kit = kit or KITS[0]
    page_bg(c)
    specs = kit.specs
    n = len(specs)
    gap_y, card_h, layout = spec_grid(kit)
    for i, spec in enumerate(specs):
        col, row = i % 2, i // 2
        x = MARGIN + col * (SPEC_W + GAP_X)
        y = MARGIN + row * (card_h + gap_y)
        if layout == "stacked":
            draw_spec_card_basic(c, x, y, SPEC_W, card_h, spec, i, kit, n)
        else:
            draw_spec_card_ledger(c, x, y, SPEC_W, card_h, spec, i, kit, n, layout)
    if layout == "stacked":
        gsize, gdy = 5.2, 0.8
    else:
        gsize, gdy = SPEC_LEDGER[layout]["gutter_size"], SPEC_LEDGER[layout]["gutter_dy"]
    for row in range(n // 2 - 1):
        gutter_c = MARGIN + row * (card_h + gap_y) + card_h + gap_y / 2.0
        draw_gutter_caption(c, gutter_c + gdy, size=gsize)


# ----------------------------------------------------------------------------
# Sheet 2 — shipping labels (2 x 4)
# ----------------------------------------------------------------------------
LABEL_BAND_H = 27.0
LABEL_STRIP_H = 1.3
LABEL_BC_BAR_H = 14.6
LABEL_BC_BOTTOM_B = 7.1      # bars bottom, mm above the card bottom
LABEL_ICON_SCALE = 0.74


def draw_label_card_full(c, x, y, w, h, lab: Label, idx: int, kit: Kit, n_labels: int):
    """BASIC L1 — the original premium shipping label (2 x 4, 66.25 mm tall)."""
    base = HexColor(lab.base)
    deep = HexColor(lab.deep)
    strip = HexColor(lab.strip)
    ink_text = lab.ink_text
    fg = INK if ink_text else WHITE
    fg_soft = HexColor("#3B3528") if ink_text else WHITE
    band_h, strip_h = LABEL_BAND_H, LABEL_STRIP_H

    rect(c, x, y, w, h, fill=WHITE)
    rect(c, x, y, w, band_h, fill=base)
    rect(c, x, y + band_h, w, strip_h, fill=strip)

    # --- top meta row ----------------------------------------------------------
    text(c, x + 6.6, y + 4.7, f"{kit.en}  ·  {kit.level}  ·  SHIPPING LABEL", "SegoeBold", 5.2, fg, tracking=1.45)
    text(c, x + w - 6.6, y + 4.7, f"LABEL {idx + 1:02d} / {n_labels:02d}", "Consolas", 5.6, fg_soft,
         align="right", tracking=0.55, alpha=0.76)

    # --- pictogram badge --------------------------------------------------------
    bcx, bcy = x + 13.0, y + 16.0
    circle(c, bcx, bcy, 7.55, stroke=fg, lw=0.55, stroke_alpha=0.42)
    dark_badge = ink_text or lab.badge_ink
    badge_fill = INK if dark_badge else WHITE
    icon_color = AMBER if dark_badge else base
    circle(c, bcx, bcy, 6.4, fill=badge_fill)
    c.saveState()
    c.translate(bcx * U, Y(bcy))
    c.scale(LABEL_ICON_SCALE, LABEL_ICON_SCALE)
    c.translate(-bcx * U, -Y(bcy))
    ICON_DRAWERS[lab.icon](c, bcx, bcy, icon_color, badge_fill)
    c.restoreState()

    # --- bilingual title (short names get a larger cut) ---------------------------
    if len(lab.cn) <= 2:
        text(c, x + 23.6, y + 16.3, lab.cn, "YaHeiBold", 26.5, fg, tracking=1.2)
        text(c, x + 23.8, y + 21.6, lab.en, "SegoeBold", 7.8, fg, tracking=1.65)
    else:
        text(c, x + 23.4, y + 15.9, lab.cn, "YaHeiBold", 20.5, fg, tracking=0.9)
        text(c, x + 23.6, y + 21.3, lab.en, "SegoeBold", 7.8, fg, tracking=1.65)

    # --- handling instruction on white ----------------------------------------------
    iy = y + band_h + strip_h
    rect(c, x + 7.0, iy + 4.05, 1.12, 1.12, fill=deep)
    rich_line(c, x + 10.2, iy + 5.2,
              [("HANDLING INSTRUCTION", "SegoeBold", 5.0, deep, 1.25),
               ("· 操作提示", "YaHeiBold", 5.35, deep, 0.8)],
              gap=1.2)
    text(c, x + 7.0, iy + 10.3, lab.instruction, "YaHeiBold", 12.2, INK, tracking=0.55)
    text(c, x + 7.0, iy + 14.3, lab.instruction_en, "SegoeSemi", 6.2, MUTED, tracking=0.4)

    # --- barcode: 72.5 mm of bars for the longest payload + 10-module quiet zones each side
    band_x = x + (w - BC_BAND_W) / 2.0
    bars_top_t = h - LABEL_BC_BOTTOM_B - LABEL_BC_BAR_H
    draw_code128(c, band_x, y + bars_top_t, BC_BAND_W, LABEL_BC_BAR_H, lab.code, quiet_modules=BC_QUIET)

    # --- footer ---------------------------------------------------------------------
    footer_t = h - 3.2
    line(c, x + 7.0, y + h - 6.0, x + w - 7.0, y + h - 6.0, HAIR, 0.55)
    rect(c, x + 7.0, y + footer_t - 1.55, 1.1, 1.1, fill=base if not ink_text else INK)
    text(c, x + 9.4, y + footer_t, f"PACKFLOW · {kit.cn} · 运输标签", "YaHeiBold", 5.3, INK, tracking=0.35)
    text(c, x + w - 7.0, y + footer_t, "Aurora Warehouse · PACKFLOW", "SegoeSemi", 5.2, MUTED,
         align="right", tracking=0.5)

    # --- dashed cut guide ---------------------------------------------------------------
    band_light = INK if ink_text else CUT_LIGHT
    edges = two_tier_cut_edges(x, y, w, h, band_h=band_h, band_light=band_light,
                               strip_h=strip_h, strip_light=CUT_LIGHT)
    draw_cut_edges(c, edges)


# --- ADVANCED: 2 x 6 compact labels (42.83 mm tall) ---------------------------
# Same 92.5 mm width -> the full 84.5 mm barcode band is kept; the coloured band
# is slimmer, the pictogram scales down and the instruction sits on one accent bar.
LABEL_COMPACT = dict(
    band_h=15.4, strip_h=0.85,
    meta_b=4.25, meta_size=4.9, meta_tr=1.2, no_size=5.1, no_tr=0.5,
    badge_x=10.4, badge_y=9.72, ring_r=5.25, badge_r=4.32, icon_scale=0.55,
    title_x=18.0, title2_b=9.98, title2_size=17.4, title_b=9.72, title_size=16.6, title_tr=0.85,
    en_x=18.2, en_b=13.3, en_size=6.3, en_tr=1.35,
    bar_h=11.6, bars_bottom_b=5.3, footer_b=2.35, foot_size=5.1, right_size=5.0,
)


def draw_label_card_compact(c, x, y, w, h, lab: Label, idx: int, kit: Kit, n_labels: int):
    """ADVANCED L2 — 2 x 6 compact shipping label with a full-size barcode."""
    base, deep, strip = HexColor(lab.base), HexColor(lab.deep), HexColor(lab.strip)
    ink_text = lab.ink_text
    fg = INK if ink_text else WHITE
    fg_soft = HexColor("#3B3528") if ink_text else WHITE
    p = LABEL_COMPACT
    band_h, strip_h = p["band_h"], p["strip_h"]
    iy = y + band_h + strip_h
    rx = x + w - 6.2

    rect(c, x, y, w, h, fill=WHITE)
    rect(c, x, y, w, band_h, fill=base)
    rect(c, x, y + band_h, w, strip_h, fill=strip)

    # top meta row
    meta_txt = f"{kit.en}  ·  {kit.level}  ·  SHIPPING LABEL"
    text(c, x + 6.4, y + p["meta_b"], meta_txt, "SegoeBold", p["meta_size"], fg, tracking=p["meta_tr"])
    no_txt = f"LABEL {idx + 1:02d} / {n_labels:02d}"
    no_w = text(c, rx, y + p["meta_b"], no_txt, "Consolas", p["no_size"], fg_soft, align="right",
                tracking=p["no_tr"], alpha=0.78)
    meta_end = x + 6.4 + text_width(meta_txt, "SegoeBold", p["meta_size"], p["meta_tr"]) / U
    if meta_end > rx - no_w - 2.0:
        raise ValueError(f"compact label meta collides on {kit.key}/{lab.key}")

    # pictogram badge
    bcx, bcy = x + p["badge_x"], y + p["badge_y"]
    circle(c, bcx, bcy, p["ring_r"], stroke=fg, lw=0.5, stroke_alpha=0.42)
    dark_badge = ink_text or lab.badge_ink
    badge_fill = INK if dark_badge else WHITE
    icon_color = AMBER if dark_badge else base
    circle(c, bcx, bcy, p["badge_r"], fill=badge_fill)
    c.saveState()
    c.translate(bcx * U, Y(bcy))
    c.scale(p["icon_scale"], p["icon_scale"])
    c.translate(-bcx * U, -Y(bcy))
    ICON_DRAWERS[lab.icon](c, bcx, bcy, icon_color, badge_fill)
    c.restoreState()

    # bilingual title + English name
    short = len(lab.cn) <= 2
    tsize = p["title2_size"] if short else p["title_size"]
    tb = p["title2_b"] if short else p["title_b"]
    tw = text(c, x + p["title_x"], y + tb, lab.cn, "YaHeiBold", tsize, fg, tracking=p["title_tr"])
    ew = text(c, x + p["en_x"], y + p["en_b"], lab.en, "SegoeBold", p["en_size"], fg, tracking=p["en_tr"])
    if x + p["title_x"] + tw > rx or x + p["en_x"] + ew > rx:
        raise ValueError(f"compact label title overflows on {kit.key}/{lab.key}")

    # instruction: accent bar + CN line + EN line
    rect(c, x + 6.8, iy + 1.35, 0.9, 6.55, fill=deep, r=0.45)
    cw = text(c, x + 9.5, iy + 4.95, lab.instruction, "YaHeiBold", 11.4, INK, tracking=0.5)
    ew2 = text(c, x + 9.5, iy + 8.05, lab.instruction_en, "SegoeSemi", 5.6, MUTED, tracking=0.35)
    if x + 9.5 + cw > rx or x + 9.5 + ew2 > rx:
        raise ValueError(f"compact label instruction overflows on {kit.key}/{lab.key}")

    # barcode: full 84.5 mm band on pure white
    band_x = x + (w - BC_BAND_W) / 2.0
    bars_top = y + h - p["bars_bottom_b"] - p["bar_h"]
    draw_code128(c, band_x, bars_top, BC_BAND_W, p["bar_h"], lab.code, quiet_modules=BC_QUIET)

    # footer (no rule: bars sit close)
    fb = y + h - p["footer_b"]
    rect(c, x + 6.8, fb - 1.5, 1.05, 1.05, fill=INK if ink_text else base)
    ltxt = f"PACKFLOW · {kit.cn} · 运输标签"
    lw = text(c, x + 9.15, fb, ltxt, "YaHeiBold", p["foot_size"], INK, tracking=0.3)
    rtxt = "Aurora Warehouse · PACKFLOW"
    rw = text(c, rx, fb, rtxt, "SegoeSemi", p["right_size"], MUTED, align="right", tracking=0.5)
    if x + 9.15 + lw > rx - rw - 2.0:
        raise ValueError(f"compact label footer collides on {kit.key}/{lab.key}")

    draw_cut_edges(c, two_tier_cut_edges(x, y, w, h, band_h=band_h, band_light=INK if ink_text else CUT_LIGHT,
                                         strip_h=strip_h, strip_light=CUT_LIGHT))


# --- MASTER: 2 x 8 slim labels (31.825 mm tall) --------------------------------
# Badge at far left, big bilingual title in the middle, card number + kit mark
# stacked at right; one instruction line (CN + EN) above a 10.4 mm barcode.
LABEL_SLIM = dict(
    band_h=10.0, strip_h=0.8,
    badge_x=7.3, badge_y=5.05, ring_r=3.62, badge_r=3.0, icon_scale=0.39,
    title_x=12.9, title2_b=6.2, title2_size=16.4, title_b=6.0, title_size=13.2, title_tr=0.7,
    en_x=13.0, en2_b=8.9, en2_size=5.3, en_b=8.95, en_size=5.0, en_tr=1.15,
    no_b=4.05, no_size=4.7, no_tr=0.5, kit_b=7.3, kit_size=4.6, kit_tr=1.15,
    cn_x=9.5, cn_size=9.0, cn_tr=0.4, en_i_size=5.0, en_i_tr=0.25, en_i_gap=1.8,
    bar_h=10.4, bars_bottom_b=5.15, footer_b=2.25, foot_size=4.9, right_size=4.8,
)


def draw_label_card_slim(c, x, y, w, h, lab: Label, idx: int, kit: Kit, n_labels: int):
    """MASTER L3 — 2 x 8 slim shipping label; barcode still 84.5 mm wide."""
    base, deep, strip = HexColor(lab.base), HexColor(lab.deep), HexColor(lab.strip)
    ink_text = lab.ink_text
    fg = INK if ink_text else WHITE
    fg_soft = HexColor("#3B3528") if ink_text else WHITE
    p = LABEL_SLIM
    band_h, strip_h = p["band_h"], p["strip_h"]
    iy = y + band_h + strip_h
    rx = x + w - 6.2

    rect(c, x, y, w, h, fill=WHITE)
    rect(c, x, y, w, band_h, fill=base)
    rect(c, x, y + band_h, w, strip_h, fill=strip)

    # pictogram badge
    bcx, bcy = x + p["badge_x"], y + p["badge_y"]
    circle(c, bcx, bcy, p["ring_r"], stroke=fg, lw=0.45, stroke_alpha=0.42)
    dark_badge = ink_text or lab.badge_ink
    badge_fill = INK if dark_badge else WHITE
    icon_color = AMBER if dark_badge else base
    circle(c, bcx, bcy, p["badge_r"], fill=badge_fill)
    c.saveState()
    c.translate(bcx * U, Y(bcy))
    c.scale(p["icon_scale"], p["icon_scale"])
    c.translate(-bcx * U, -Y(bcy))
    ICON_DRAWERS[lab.icon](c, bcx, bcy, icon_color, badge_fill)
    c.restoreState()

    # right-hand stack: card number + kit mark
    no_txt = f"LABEL {idx + 1:02d} / {n_labels:02d}"
    text(c, rx, y + p["no_b"], no_txt, "Consolas", p["no_size"], fg_soft, align="right", tracking=p["no_tr"], alpha=0.78)
    kit_txt = f"{kit.en}  ·  {kit.level}"
    kx = rx - text_width(kit_txt, "SegoeBold", p["kit_size"], p["kit_tr"]) / U
    text(c, rx, y + p["kit_b"], kit_txt, "SegoeBold", p["kit_size"], fg_soft, align="right", tracking=p["kit_tr"], alpha=0.82)

    # bilingual title + English name
    short = len(lab.cn) <= 2
    tsize = p["title2_size"] if short else p["title_size"]
    tb = p["title2_b"] if short else p["title_b"]
    tw = text(c, x + p["title_x"], y + tb, lab.cn, "YaHeiBold", tsize, fg, tracking=p["title_tr"])
    esize = p["en2_size"] if short else p["en_size"]
    eb = p["en2_b"] if short else p["en_b"]
    ew = text(c, x + p["en_x"], y + eb, lab.en, "SegoeBold", esize, fg, tracking=p["en_tr"])
    if x + p["title_x"] + tw > kx - 2.0 or x + p["en_x"] + ew > kx - 2.0:
        raise ValueError(f"slim label title collides with right stack on {kit.key}/{lab.key} "
                         f"(title_end={x + p['title_x'] + tw:.1f}, en_end={x + p['en_x'] + ew:.1f}, right={kx:.1f})")

    # single instruction line: accent bar + CN + inline EN
    rect(c, x + 6.8, iy + 1.22, 0.8, 3.95, fill=deep, r=0.4)
    cw = text(c, x + p["cn_x"], iy + 3.85, lab.instruction, "YaHeiBold", p["cn_size"], INK, tracking=p["cn_tr"])
    en_x = x + p["cn_x"] + cw + p["en_i_gap"]
    avail = rx - en_x
    es = p["en_i_size"]
    chosen = None
    for cand in (p["en_i_size"], 4.8, 4.6, 4.4, 4.2, 4.0):
        if text_width(lab.instruction_en, "SegoeSemi", cand, p["en_i_tr"]) / U <= avail:
            es = cand
            chosen = cand
            break
    if chosen is None:
        raise ValueError(f"slim label instruction too wide on {kit.key}/{lab.key}")
    text(c, en_x, iy + 3.92, lab.instruction_en, "SegoeSemi", es, MUTED, tracking=p["en_i_tr"])

    # barcode: full 84.5 mm band on pure white
    band_x = x + (w - BC_BAND_W) / 2.0
    bars_top = y + h - p["bars_bottom_b"] - p["bar_h"]
    draw_code128(c, band_x, bars_top, BC_BAND_W, p["bar_h"], lab.code, quiet_modules=BC_QUIET)

    # footer (no rule)
    fb = y + h - p["footer_b"]
    rect(c, x + 6.8, fb - 1.45, 1.0, 1.0, fill=INK if ink_text else base)
    ltxt = f"PACKFLOW · {kit.cn} · 运输标签"
    lw = text(c, x + 9.1, fb, ltxt, "YaHeiBold", p["foot_size"], INK, tracking=0.3)
    rtxt = "Aurora Warehouse · PACKFLOW"
    rw = text(c, rx, fb, rtxt, "SegoeSemi", p["right_size"], MUTED, align="right", tracking=0.5)
    if x + 9.1 + lw > rx - rw - 2.0:
        raise ValueError(f"slim label footer collides on {kit.key}/{lab.key}")

    draw_cut_edges(c, two_tier_cut_edges(x, y, w, h, band_h=band_h, band_light=INK if ink_text else CUT_LIGHT,
                                         strip_h=strip_h, strip_light=CUT_LIGHT))


def draw_labels_page(c, kit=None):
    kit = kit or KITS[0]
    page_bg(c)
    labels = kit.labels
    n = len(labels)
    gap_y, card_h, layout = label_grid(kit)
    for i, lab in enumerate(labels):
        col, row = i % 2, i // 2
        x = MARGIN + col * (LABEL_W + GAP_X)
        y = MARGIN + row * (card_h + gap_y)
        if layout == "full":
            draw_label_card_full(c, x, y, LABEL_W, card_h, lab, i, kit, n)
        elif layout == "compact":
            draw_label_card_compact(c, x, y, LABEL_W, card_h, lab, i, kit, n)
        else:
            draw_label_card_slim(c, x, y, LABEL_W, card_h, lab, i, kit, n)
    if layout == "full":
        gsize, gdy = 4.85, 0.8
    elif layout == "compact":
        gsize, gdy = 4.85, 0.55
    else:
        gsize, gdy = 4.55, 0.45
    for row in range(n // 2 - 1):
        gutter_c = MARGIN + row * (card_h + gap_y) + card_h + gap_y / 2.0
        draw_gutter_caption(c, gutter_c + gdy, size=gsize)


# ----------------------------------------------------------------------------
# Sheet 3 — numeric confirmation cards (2 x 5)
# ----------------------------------------------------------------------------
def numeric_pill_text(kit: Kit, idx: int) -> str:
    if kit.key == "basic":
        return f"NO. {idx + 1:02d} / 10"
    return f"{kit.level} · {idx + 1:02d} / 10"


def draw_numeric_card(c, x, y, w, h, digit: int, idx: int, kit: Kit):
    code = f"PSNUM:{digit}"
    stub_w = 22.0
    amber_w = 1.8

    rect(c, x, y, w, h, fill=WHITE)
    rect(c, x, y, stub_w, h, fill=INK)
    rect(c, x, y, amber_w, h, fill=AMBER)

    # --- dark stub -----------------------------------------------------------------
    text(c, x + 5.5, y + 8.7, "DIGIT", "SegoeBold", 5.4, WHITE, tracking=1.45, alpha=0.62)
    text(c, x + stub_w - 2.3, y + 8.7, f"{idx + 1:02d}", "ConsolasBold", 5.8, AMBER,
         align="right", tracking=0.5)
    text(c, x + (amber_w + stub_w) / 2.0, y + 34.4, str(digit), "ArialBlack", 56.0, AMBER,
         align="center", tracking=0.0)
    stub_no = f"NO. {idx + 1:02d} / 10" if kit.key == "basic" else f"{kit.level} · {idx + 1:02d} / 10"
    text(c, x + (amber_w + stub_w) / 2.0, y + 46.2, stub_no, "ConsolasBold", 5.3,
         WHITE, align="center", tracking=1.0, alpha=0.62)

    # --- white ticket body -------------------------------------------------------------
    tx = x + 23.8
    text(c, tx, y + 11.4, "数字确认码", "YaHeiBold", 13.8, INK, tracking=0.5)

    # amber card-number pill (top right)
    pill_txt = numeric_pill_text(kit, idx)
    pill_h = 5.2
    pill_w = max(18.8, text_width(pill_txt, "ConsolasBold", 5.6, 0.55) / U + 4.4)
    pill_x, pill_y = x + 90.0 - pill_w, y + 4.5
    rect(c, pill_x, pill_y, pill_w, pill_h, fill=AMBER, r=pill_h / 2.0)
    text(c, pill_x + pill_w / 2.0, pill_y + 3.72, pill_txt, "ConsolasBold", 5.6,
         INK, align="center", tracking=0.55)

    # micro line — neutral copy only; the payload never appears as readable text
    rich_line(c, tx, y + 16.55,
              [("DIGIT CONFIRMATION", "SegoeBold", 5.2, FAINT, 1.3),
               ("·", "SegoeBold", 5.2, FAINT, 0.3),
               ("数字确认", "YaHeiBold", 5.9, FAINT, 0.7)],
              gap=1.15)

    # barcode band (66 mm incl. 10-module quiet zones each side -> 56 mm of bars)
    band_x = x + 24.0
    bcx = band_x + NUM_BC_BAND_W / 2.0
    draw_code128(c, band_x, y + NUM_BC_TOP, NUM_BC_BAND_W, NUM_BC_BAR_H, code,
                 quiet_modules=NUM_BC_QUIET)

    # neutral scan hint in place of a human-readable payload (anti-spoiler)
    rich_line(c, bcx, y + 40.45,
              [("SCAN TO VERIFY", "SegoeSemi", 5.4, MUTED, 1.5),
               ("· 扫码核对", "YaHeiBold", 6.2, MUTED, 0.8)],
              align="center", gap=1.8)

    # footer
    line(c, band_x, y + 44.3, band_x + NUM_BC_BAND_W, y + 44.3, HAIR, 0.55)
    rect(c, band_x, y + 46.95, 1.05, 1.05, fill=AMBER)
    rtxt = "Aurora Warehouse · PACKFLOW"
    rsize = 5.3 if kit.key == "basic" else 4.9
    rw = text_width(rtxt, "SegoeSemi", rsize, 0.35) / U
    ltxt = "PACKFLOW · 数字确认卡" if kit.key == "basic" else f"PACKFLOW · {kit.cn} · 数字确认卡"
    avail = NUM_BC_BAND_W - 2.25 - rw - 2.4
    lsize, lw = 5.5, 0.0
    for cand in ((5.5,) if kit.key == "basic" else (5.3, 5.1, 4.9, 4.7, 4.5, 4.3, 4.1)):
        lw = text_width(ltxt, "YaHeiBold", cand, 0.3) / U
        if lw <= avail:
            lsize = cand
            break
    else:
        raise ValueError(f"numeric footer too wide for {kit.key}: {lw:.1f} > {avail:.1f}")
    text(c, band_x + 2.25, y + 48.35, ltxt, "YaHeiBold", lsize, INK, tracking=0.3)
    text(c, band_x + NUM_BC_BAND_W, y + 48.35, rtxt, "SegoeSemi", rsize, MUTED, align="right", tracking=0.35)

    # --- dashed cut guide --------------------------------------------------------------
    edges = [
        (x, y, x + amber_w, y, None),
        (x + amber_w, y, x + stub_w, y, CUT_LIGHT),
        (x + stub_w, y, x + w, y, None),
        (x, y + h, x + amber_w, y + h, None),
        (x + amber_w, y + h, x + stub_w, y + h, CUT_LIGHT),
        (x + stub_w, y + h, x + w, y + h, None),
        (x, y, x, y + h, None),
        (x + w, y, x + w, y + h, None),
    ]
    draw_cut_edges(c, edges)


def numeric_row_top(row: int) -> float:
    return MARGIN + row * (NUM_H + NUM_GAP_Y)


def draw_numeric_page(c, kit=None):
    kit = kit or KITS[0]
    page_bg(c)
    for idx, digit in enumerate(DIGITS):
        col, row = idx % 2, idx // 2
        x = MARGIN + col * (NUM_W + NUM_GAP_X)
        y = numeric_row_top(row)
        draw_numeric_card(c, x, y, NUM_W, NUM_H, digit, idx, kit)
    # one cut caption in the first gutter (4 mm tall)
    gap_center = numeric_row_top(0) + NUM_H + NUM_GAP_Y / 2.0
    draw_gutter_caption(c, gap_center + 0.8, size=4.85)


# ----------------------------------------------------------------------------
# PDF assembly
# ----------------------------------------------------------------------------
def pdf_plan():
    """All 12 PDFs: 4 per difficulty kit (specs, labels, numeric, all-in-one)."""
    plan = []
    for kit in KITS:
        f = kit.filenames()
        tag = f"{kit.cn}（{kit.en} {kit.level}）"
        subj = f"Print-ready A4 materials for the PackFlow packing/sorting workstation game — {kit.en} {kit.level}"
        plan += [
            dict(kit=kit, kind="specs", filename=f["specs"], title=f"PackFlow · {tag} · 包装规格卡 / Packaging Specs (A4)",
                 subject=subj, drawers=[(draw_specs_page, kit)]),
            dict(kit=kit, kind="labels", filename=f["labels"], title=f"PackFlow · {tag} · 运输标签 / Shipping Labels (A4)",
                 subject=subj, drawers=[(draw_labels_page, kit)]),
            dict(kit=kit, kind="numeric", filename=f["numeric"], title=f"PackFlow · {tag} · 数字确认卡 / Numeric Cards 0–9 (A4)",
                 subject=subj, drawers=[(draw_numeric_page, kit)]),
            dict(kit=kit, kind="all", filename=f["all"], title=f"PackFlow · {tag} · 打印总集 / All-in-One Print Pack (3 pages)",
                 subject=subj, drawers=[(draw_specs_page, kit), (draw_labels_page, kit), (draw_numeric_page, kit)]),
        ]
    return plan


def make_pdf(path: Path, drawers, title: str, subject: str):
    c = canvas.Canvas(str(path), pagesize=(PAGE_W * U, PAGE_H * U), pageCompression=1)
    c.setTitle(title)
    c.setAuthor("Aurora Warehouse · PackFlow")
    c.setSubject(subject)
    c.setCreator("PackFlow print generator (reportlab)")
    c.setKeywords("PackFlow, Aurora Warehouse, Code 128, barcode, A4, printable, 包装分拣")
    for drawer in drawers:
        drawer(c)
        c.showPage()
    c.save()


def build_pdfs():
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    built = []
    for item in pdf_plan():
        path = OUT_DIR / item["filename"]
        make_pdf(path, [(lambda c, d=drawer, k=kit: d(c, k)) for drawer, kit in item["drawers"]], item["title"], item["subject"])
        built.append(path)
    return built


# ----------------------------------------------------------------------------
# Verification
# ----------------------------------------------------------------------------
import zxingcpp  # noqa: E402  (imported after fitz check for a clearer error)
from pypdf import PdfReader  # noqa: E402
from PIL import ImageChops  # noqa: E402

PREVIEW_WIDTH = 1320


def rasterize(page, dpi: float) -> Image.Image:
    zoom = dpi / 72.0
    pix = page.get_pixmap(matrix=fitz.Matrix(zoom, zoom), alpha=False, colorspace=fitz.csRGB)
    return Image.frombytes("RGB", (pix.width, pix.height), pix.samples)


def decode_image(img: Image.Image):
    results = zxingcpp.read_barcodes(img)
    out = []
    for r in results:
        fmt = getattr(r, "format", None)
        fmt_name = str(fmt) if fmt is not None else ""
        out.append({"text": r.text, "format": fmt_name})
    return out


def expected_pages(pdf_name: str):
    """Exact expected decoded payloads per page for any of the 12 PDFs."""
    for item in pdf_plan():
        if item["filename"] != pdf_name:
            continue
        kit = item["kit"]
        spec_codes = [s.code for s in kit.specs]
        label_codes = [l.code for l in kit.labels]
        if item["kind"] == "specs":
            return [spec_codes]
        if item["kind"] == "labels":
            return [label_codes]
        if item["kind"] == "numeric":
            return [list(DIGIT_CODES)]
        return [spec_codes, label_codes, list(DIGIT_CODES)]
    raise KeyError(pdf_name)


def required_visible_strings(kit: Kit, kind: str):
    """Human-facing strings that must really be present in the PDF text layer."""
    req = []
    if kind in ("specs", "all"):
        n = len(kit.specs)
        for i, s in enumerate(kit.specs):
            req += [s.letter, s.cn, s.en, s.dims, s.material,
                    f"NO. {i + 1:02d} / {n:02d}", f"SIZE TIER {i + 1:02d} / {n:02d}"]
        req += [f"PACKFLOW · {kit.cn} · 包装规格卡", f"{kit.en} · {kit.level} · PACKAGING SPEC",
                "INNER DIMENSIONS", "MAX LOAD"]
    if kind in ("labels", "all"):
        n = len(kit.labels)
        for i, l in enumerate(kit.labels):
            req += [l.cn, l.en, l.instruction, l.instruction_en, f"LABEL {i + 1:02d} / {n:02d}"]
        req += [f"PACKFLOW · {kit.cn} · 运输标签", f"{kit.en} · {kit.level}", "Aurora Warehouse · PACKFLOW"]
    if kind in ("numeric", "all"):
        for i in range(10):
            req += [numeric_pill_text(kit, i)]
        num_footer = "PACKFLOW · 数字确认卡" if kit.key == "basic" else f"PACKFLOW · {kit.cn} · 数字确认卡"
        req += ["数字确认码", num_footer, "SCAN TO VERIFY", "DIGIT CONFIRMATION",
                "Aurora Warehouse · PACKFLOW"]
    return req


def verify_pdfs():
    report = {}
    failures = []
    all_ok = True
    for item in pdf_plan():
        pdf_name = item["filename"]
        kit = item["kit"]
        kind = item["kind"]
        path = OUT_DIR / pdf_name
        entry = {"path": str(path.relative_to(ROOT)).replace("\\", "/"), "bytes": path.stat().st_size,
                 "kit": kit.key, "kind": kind}
        reader = PdfReader(str(path))
        n_pages = len(reader.pages)
        exp_pages = expected_pages(pdf_name)
        entry["pages"] = n_pages
        entry["expected_pages"] = len(exp_pages)
        sizes = []
        a4_ok = True
        for page in reader.pages:
            box = page.mediabox
            w_pt, h_pt = float(box.width), float(box.height)
            sizes.append([round(w_pt, 2), round(h_pt, 2)])
            if abs(w_pt - 595.28) > 2.0 or abs(h_pt - 841.89) > 2.0:
                a4_ok = False
        entry["page_sizes_pt"] = sizes
        entry["a4_portrait_ok"] = a4_ok
        meta = reader.metadata or {}
        entry["metadata"] = {
            "title": str(meta.get("/Title", "")),
            "author": str(meta.get("/Author", "")),
        }
        try:
            pypdf_text = "\n".join((pg.extract_text() or "") for pg in reader.pages)
        except Exception as exc:  # pragma: no cover - defensive only
            pypdf_text = ""
            entry["pypdf_text_error"] = repr(exc)
        if n_pages != len(exp_pages):
            failures.append(f"{pdf_name}: page count {n_pages} != {len(exp_pages)}")
            all_ok = False
        if not a4_ok:
            failures.append(f"{pdf_name}: page size not A4 portrait ±2pt: {sizes}")
            all_ok = False

        # --- rasterise with fitz and decode every barcode ---
        fitz_doc = fitz.open(str(path))
        dec_300 = []
        dec_200 = []
        page_results = []
        page_texts = []
        for pi, page in enumerate(fitz_doc):
            exp = exp_pages[pi] if pi < len(exp_pages) else []
            page_texts.append(page.get_text("text") or "")
            img300 = rasterize(page, 300)
            res300 = decode_image(img300)
            img200 = rasterize(page, 200)
            res200 = decode_image(img200)
            dec_300.extend(r["text"] for r in res300)
            dec_200.extend(r["text"] for r in res200)
            texts300 = [r["text"] for r in res300]
            texts200 = [r["text"] for r in res200]
            ok300 = sorted(texts300) == sorted(exp) and len(texts300) == len(exp)
            ok200 = sorted(texts200) == sorted(exp) and len(texts200) == len(exp)
            formats_ok = all("128" in r["format"] for r in res300)
            page_results.append({
                "page": pi + 1,
                "raster_px_300dpi": [img300.width, img300.height],
                "expected": exp,
                "decoded_300dpi": texts300,
                "decoded_formats": sorted({r["format"] for r in res300}),
                "decoded_200dpi": texts200,
                "exact_match_300dpi": ok300,
                "exact_match_200dpi": ok200,
                "all_code128": formats_ok,
            })
            if not ok300:
                failures.append(f"{pdf_name} p{pi + 1}: 300dpi decode mismatch: got {texts300}, expected {exp}")
                all_ok = False
            if not ok200:
                failures.append(f"{pdf_name} p{pi + 1}: 200dpi decode mismatch: got {texts200}, expected {exp}")
                all_ok = False
            if not formats_ok:
                failures.append(f"{pdf_name} p{pi + 1}: non-Code128 format decoded: {[r['format'] for r in res300]}")
                all_ok = False
            if len(res300) != len(exp):
                all_ok = False

        # --- anti-spoiler audit: payloads must never be readable in the text layer ---
        fitz_text = "\n".join(page_texts)
        all_codes = [c for e in exp_pages for c in e]
        spoiler_tokens = ("PSSPEC", "PSLABEL", "PSNUM", "条码值", "CATEGORY")
        leaked_codes = [c for c in all_codes if c in fitz_text or c in pypdf_text]
        leaked_tokens = [t for t in spoiler_tokens if t in fitz_text or t in pypdf_text]
        hidden_ok = not leaked_codes and not leaked_tokens
        entry["anti_spoiler"] = {
            "rule": "raw payloads are never printed as readable text and never enter the PDF text layer",
            "text_layer_chars_fitz": len(fitz_text),
            "leaked_raw_codes_in_text_layer": leaked_codes,
            "leaked_tokens_in_text_layer": leaked_tokens,
            "raw_visible_occurrences": sum((fitz_text + "\n" + pypdf_text).count(c) for c in all_codes),
            "payload_hidden_ok": hidden_ok,
        }
        if not hidden_ok:
            failures.append(f"{pdf_name}: payload leaked in text layer: codes={leaked_codes}, tokens={leaked_tokens}")
            all_ok = False

        # --- completeness audit: every human-facing name / value is really in the text layer ---
        required_visible = required_visible_strings(kit, kind)
        norm_text = "".join((fitz_text + "\n" + pypdf_text).split())
        missing_visible = [t for t in required_visible if "".join(t.split()) not in norm_text]
        entry["visible_content"] = {
            "checked_strings": len(required_visible),
            "missing_in_text_layer": missing_visible,
            "all_present": not missing_visible,
        }
        if missing_visible:
            failures.append(f"{pdf_name}: visible strings missing from text layer: {missing_visible}")
            all_ok = False

        entry["decoded_300dpi"] = dec_300
        entry["decoded_200dpi"] = dec_200
        entry["decoded_count"] = len(dec_300)
        entry["expected_count"] = sum(len(e) for e in exp_pages)
        entry["exact_match"] = (
            len(dec_300) == entry["expected_count"]
            and sorted(dec_300) == sorted(c for e in exp_pages for c in e)
            and all(p["all_code128"] for p in page_results)
        )
        entry["pages_detail"] = page_results
        fitz_doc.close()
        report[pdf_name] = entry
    return report, failures, all_ok


def make_previews():
    info = {}
    failures = []
    import numpy as np
    for kit in KITS:
        f = kit.filenames()
        sources = [
            ("specs", f["specs"], f["specs_png"], [s.code for s in kit.specs]),
            ("labels", f["labels"], f["labels_png"], [l.code for l in kit.labels]),
            ("numeric", f["numeric"], f["numeric_png"], list(DIGIT_CODES)),
        ]
        for kind, pdf_name, png_name, exp in sources:
            doc = fitz.open(str(OUT_DIR / pdf_name))
            page = doc[0]
            zoom = PREVIEW_WIDTH / page.rect.width
            pix = page.get_pixmap(matrix=fitz.Matrix(zoom, zoom), alpha=False, colorspace=fitz.csRGB)
            img = Image.frombytes("RGB", (pix.width, pix.height), pix.samples)
            out = OUT_DIR / png_name
            img.save(out, "PNG", optimize=True)
            doc.close()

            # --- quality probes on the saved PNG ---
            chk = Image.open(out).convert("RGB")
            arr = np.asarray(chk).astype("float32")
            gray = arr.mean(axis=2)
            non_paper = float((abs(arr - arr[0, 0]).max(axis=2) > 12).mean())
            # every ink pixel must stay inside the sheet margins (nothing clipped at the page edge)
            mask = abs(arr - arr[0, 0]).max(axis=2) > 12
            ys, xs = np.where(mask)
            px_per_mm = chk.width / PAGE_W
            bbox_mm = [
                round(float(xs.min()) / px_per_mm, 2),
                round(float(ys.min()) / px_per_mm, 2),
                round(float(xs.max() + 1) / px_per_mm, 2),
                round(float(ys.max() + 1) / px_per_mm, 2),
            ]
            margins_ok = bbox_mm[0] >= 9.0 and bbox_mm[1] >= 9.0 and bbox_mm[2] <= PAGE_W - 9.0 and bbox_mm[3] <= PAGE_H - 9.0
            dec = [r["text"] for r in decode_image(chk)]
            stats = {
                "kit": kit.key,
                "kind": kind,
                "source_pdf": pdf_name,
                "width": chk.width,
                "height": chk.height,
                "bytes": out.stat().st_size,
                "mean_luma": round(float(gray.mean()), 2),
                "std_luma": round(float(gray.std()), 2),
                "non_paper_fraction": round(non_paper, 4),
                "ink_bbox_mm": bbox_mm,
                "ink_inside_margins": margins_ok,
                "distinct_colors_sampled": len({tuple(int(v) for v in px) for px in arr[::17, ::17].reshape(-1, 3)}),
                "expected_barcodes": len(exp),
                "decode_at_preview_scale": dec,
                "preview_decode_all_ok": sorted(dec) == sorted(exp),
            }
            stats["preview_width_ok"] = 1200 <= chk.width <= 1400
            stats["non_blank"] = stats["std_luma"] > 8.0 and non_paper > 0.08 and stats["distinct_colors_sampled"] > 50
            info[png_name] = stats
            if not stats["preview_width_ok"]:
                failures.append(f"{png_name}: width {chk.width} outside 1200–1400")
            if not stats["non_blank"]:
                failures.append(f"{png_name}: blank/near-blank preview")
            if not margins_ok:
                failures.append(f"{png_name}: ink outside safe margins: bbox={bbox_mm}mm")
            if not stats["preview_decode_all_ok"]:
                failures.append(f"{png_name}: preview-scale decode mismatch: got {dec}, expected {exp}")
    return info, failures


def camera_simulation():
    """Extra robustness evidence: decode every single-sheet PDF under a 'phone photo' degrade."""
    from PIL import ImageEnhance
    import numpy as np

    sim = {}
    failures = []
    for kit in KITS:
        f = kit.filenames()
        for kind in ("specs", "labels", "numeric"):
            pdf_name = f[kind]
            doc = fitz.open(str(OUT_DIR / pdf_name))
            img = rasterize(doc[0], 150)
            doc.close()
            exp = expected_pages(pdf_name)[0]
            rng = np.random.default_rng(7)
            rot = img.rotate(2.6, resample=Image.BICUBIC, expand=True, fillcolor=(250, 247, 241))
            # crop back to the sheet proportions after rotation to drop empty borders
            w0, h0 = img.size
            left = (rot.width - w0) // 2
            top = (rot.height - h0) // 2
            rot = rot.crop((left, top, left + w0, top + h0))
            blurred = rot.filter(ImageFilter.GaussianBlur(radius=0.75))
            arr = np.asarray(blurred).astype("float32")
            arr = arr * 0.93 + 6.0
            arr = arr + rng.normal(0, 3.2, arr.shape)
            arr = np.clip(arr, 0, 255).astype("uint8")
            degraded = Image.fromarray(arr, "RGB")
            buf = __import__("io").BytesIO()
            degraded.save(buf, "JPEG", quality=72)
            buf.seek(0)
            jpg = Image.open(buf).convert("RGB")
            texts = [r["text"] for r in decode_image(jpg)]
            ok = sorted(texts) == sorted(exp)
            sim[pdf_name] = {
                "kit": kit.key,
                "kind": kind,
                "description": "150 DPI raster → rotate +2.6° → Gaussian blur 0.75px → brightness 0.93+6 → gaussian noise σ3.2 → JPEG q72",
                "expected_count": len(exp),
                "decoded_count": len(texts),
                "decoded": texts,
                "all_decoded": ok,
                "missing": sorted(set(exp) - set(texts)),
            }
            if not ok:
                failures.append(f"{pdf_name}: camera-simulation decode mismatch: got {texts}, expected {exp}")
    return sim, failures


def main():
    t0 = time.time()
    register_fonts()
    built = build_pdfs()
    print("Generated PDFs:")
    for p in built:
        print(f"  {p.name:30s} {p.stat().st_size:>9,d} bytes")

    pdf_report, pdf_failures, pdf_ok = verify_pdfs()
    preview_report, preview_failures = make_previews()
    sim_report, sim_failures = camera_simulation()

    print("\nPDF verification (pypdf + PyMuPDF + zxing-cpp):")
    for name, e in pdf_report.items():
        sizes = ", ".join(f"{w:.2f}×{h:.2f}" for w, h in e["page_sizes_pt"])
        print(f"  {name:30s} [{e['kit']:8s} {e['kind']:7s}] pages={e['pages']} size={sizes}pt A4={e['a4_portrait_ok']} "
              f"300dpi={len(e['decoded_300dpi'])}/{e['expected_count']} "
              f"200dpi={len(e['decoded_200dpi'])}/{e['expected_count']} match={e['exact_match']} "
              f"payload_hidden={e['anti_spoiler']['payload_hidden_ok']} raw_visible={e['anti_spoiler']['raw_visible_occurrences']} "
              f"visible_ok={e['visible_content']['all_present']}")
        for p in e["pages_detail"]:
            print(f"      p{p['page']}: {len(p['decoded_300dpi'])} barcodes -> {p['decoded_300dpi']}")

    print("\nPreview PNGs:")
    for name, s in preview_report.items():
        print(f"  {name:32s} {s['width']}×{s['height']}px  {s['bytes']:>8,d} bytes  "
              f"std={s['std_luma']} non_paper={s['non_paper_fraction']} colors={s['distinct_colors_sampled']} "
              f"preview_decode={len(s['decode_at_preview_scale'])}/{s['expected_barcodes']} ok={s['preview_decode_all_ok']} "
              f"ink_bbox_mm={s['ink_bbox_mm']} margins_ok={s['ink_inside_margins']}")

    print("\nCamera simulation (degraded 150-DPI raster):")
    for name, s in sim_report.items():
        print(f"  {name:22s} {s['decoded_count']}/{s['expected_count']} decoded  missing={s['missing']}")

    inventory = {}
    for kit in KITS:
        inventory[kit.key] = {
            "level": kit.level, "cn": kit.cn, "en": kit.en,
            "specs": len(kit.specs), "labels": len(kit.labels), "digits": len(DIGITS),
            "total_codes": kit.total_codes,
            "spec_codes": [s.code for s in kit.specs],
            "label_codes": [l.code for l in kit.labels],
            "digit_codes": list(DIGIT_CODES),
            "files": kit.filenames(),
        }
    totals = {
        "kits": len(KITS),
        "pdfs": len(pdf_report),
        "previews": len(preview_report),
        "specs": sum(len(k.specs) for k in KITS),
        "labels": sum(len(k.labels) for k in KITS),
        "digits": sum(len(DIGITS) for _ in KITS),
        "total_codes": sum(k.total_codes for k in KITS),
    }
    all_failures = pdf_failures + preview_failures + sim_failures
    report = {
        "generated_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "generator": "scripts/pack-sort/generate_print_pdfs.py",
        "style": "Aurora Warehouse · PackFlow",
        "symbology": "Code 128-B (vector), ASCII raw values, 10-module quiet zones",
        "kits": [
            {"key": "basic", "level": "L1", "name": "基础物料包 / BASIC KIT"},
            {"key": "advanced", "level": "L2", "name": "进阶物料包 / ADVANCED KIT"},
            {"key": "master", "level": "L3", "name": "大师物料包 / MASTER KIT"},
        ],
        "inventory": {
            **inventory,
            "totals": totals,
        },
        "anti_spoiler": {
            "rule": "no raw payload (PSSPEC:/PSLABEL:/PSNUM:) is rendered as readable text or stored in any PDF text layer",
            "all_pdfs_payload_hidden": all(e["anti_spoiler"]["payload_hidden_ok"] for e in pdf_report.values()),
            "raw_visible_occurrences_total": sum(e["anti_spoiler"]["raw_visible_occurrences"] for e in pdf_report.values()),
        },
        "expected_codes": {kit.key: expected_pages(kit.filenames()["all"]) for kit in KITS},
        "pdfs": pdf_report,
        "previews": preview_report,
        "camera_simulation": sim_report,
        "failures": all_failures,
        "all_passed": pdf_ok and not preview_failures and not sim_failures,
        "elapsed_seconds": round(time.time() - t0, 1),
    }
    REPORT_PATH.write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"\nReport: {REPORT_PATH}")
    print(f"Inventory: {totals['pdfs']} PDFs, {totals['previews']} previews, "
          f"{totals['specs']} spec cards, {totals['labels']} labels, {totals['digits']} digit cards, "
          f"{totals['total_codes']} barcodes across kits")
    print(f"ALL PASSED: {report['all_passed']}  ({report['elapsed_seconds']}s)")
    if not report["all_passed"]:
        print("FAILURES:")
        for f in report["failures"]:
            print("  -", f)
        raise SystemExit(1)


if __name__ == "__main__":
    try:
        sys.stdout.reconfigure(errors="replace")
    except Exception:
        pass
    main()
