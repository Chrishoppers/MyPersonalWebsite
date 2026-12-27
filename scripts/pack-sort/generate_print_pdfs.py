# -*- coding: utf-8 -*-
"""PackFlow — printable A4 sheets + preview PNGs for the packing/sorting game.

Design system: "Aurora Warehouse · PackFlow" (warm paper, ink navy, safety amber).

Outputs (wwwroot/pack-sort/print/), three difficulty kits — BASIC L1 / ADVANCED L2 / MASTER L3
(catalogue mirrors PackSort/Models/PackSortModels.cs; cards are shared across kits):
    Every kit ships 4 PDFs: <prefix>packaging-specs.pdf, <prefix>labels.pdf,
    <prefix>numeric-cards.pdf and <prefix>all-in-one.pdf (specs → labels → numeric).
      BASIC    prefix ""          8 specs  (2x4, 1 sheet: 8)       10 labels (2x4: 8+2)   10 digits    all-in-one 4 pages, 28 barcodes
      ADVANCED prefix "advanced-" 12 specs (2x4: 8+4)              16 labels (2x4: 8+8)   10 digits    all-in-one 5 pages, 38 barcodes
      MASTER   prefix "master-"   16 specs (2x4: 8+8)              24 labels (2x4: 8+8+8) 10 digits    all-in-one 6 pages, 50 barcodes
    Short final sheets (ADVANCED specs p2, BASIC labels p2) are centred above an ink
    "kit complete" end plaque; every other sheet is a full 2 x 4 grid.
    Preview PNGs: 9 vertical contact sheets (preview-<kit>-<kind>.png, 1320 px wide;
    BASIC keeps preview-specs/labels/numeric.png as 3 aliases), 15 full-size page images
    (preview-<kit>-<kind>-pN.png, 1320x1867: BASIC 4, ADVANCED 5, MASTER 6) and 4 BASIC
    legacy page aliases (preview-specs-p1.png, preview-labels-p1/p2.png, preview-numeric-p1.png).
    Total: 12 PDFs, 31 PNGs, 36 spec cards, 50 labels, 30 digit cards, 116 barcodes.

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
import math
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
# Canonical round-3 catalogue (mirrors PackSort/Models/PackSortModels.cs):
#   specs  BASIC 8, ADVANCED 12, MASTER 16   (all unique across the 3 kits)
#   labels BASIC 10, ADVANCED 16, MASTER 24  (all unique across the 3 kits)
# Every kit shares the same roomy card geometry; the kits differ in how many
# cards they carry and therefore in how many A4 sheets they need.
# ----------------------------------------------------------------------------
MAILER_SPEC = Spec("BAG", "软包", "MAILER", "35 × 28 × 6", "1.2", "共挤气泡膜", "PSSPEC:BAG")
MEGA_SPEC = Spec("MEGA", "巨无霸托盘箱", "MEGA PALLET", "100 × 80 × 70", "40", "蜂窝板 + 托盘 + 缠绕膜", "PSSPEC:MEGA")
DOC_SPEC = Spec("DOC", "文件封", "DOCUMENT MAILER", "40 × 30 × 4", "1.0", "牛皮纸气泡信封", "PSSPEC:DOC")
CRATE_SPEC = Spec("CRATE", "加固木箱", "WOODEN CRATE", "70 × 50 × 40", "32", "实木框架 + 防震内衬 + 钢带", "PSSPEC:CRATE")
PADDED_SPEC = Spec("PADDED", "气泡信封", "PADDED MAILER", "34 × 26 × 8", "1.0", "共挤气泡膜 + 防水层", "PSSPEC:PADDED")
TUBE_SPEC = Spec("TUBE", "圆筒", "POSTAL TUBE", "65 × 14 × 14", "1.2", "加厚牛皮纸筒 + 端盖", "PSSPEC:TUBE")
COOL_SPEC = Spec("COOL", "冷链保温箱", "COOL CHAIN BOX", "50 × 40 × 40", "12.0", "EPS 保温层 + 冰袋 + 铝箔", "PSSPEC:COOL")
HAZ_SPEC = Spec("HAZ", "危品专用箱", "HAZMAT BOX", "45 × 35 × 30", "10.0", "阻燃隔层 + 防漏吸附 + 危标", "PSSPEC:HAZ")
GIFT_SPEC = Spec("GIFT", "礼品礼盒", "GIFT BOX", "38 × 28 × 18", "5.0", "硬质礼盒 + 缎带 + 缓冲内衬", "PSSPEC:GIFT")
LUX_SPEC = Spec("LUX", "贵重品保险箱", "LUXURY VAULT", "45 × 35 × 25", "8.0", "防篡改箱体 + 锁扣 + 防震内衬", "PSSPEC:LUX")
ALL_SPECS = {s.letter: s for s in SPECS + [
    MAILER_SPEC, MEGA_SPEC, DOC_SPEC, CRATE_SPEC, PADDED_SPEC, TUBE_SPEC, COOL_SPEC, HAZ_SPEC, GIFT_SPEC, LUX_SPEC,
]}

EXTRA_LABELS = [
    # --- round-2 labels (hints aligned to the canonical backend catalogue) ----
    Label(
        key="COLD", cn="冷藏保鲜", en="KEEP REFRIGERATED",
        instruction="恒温冷链 · 及时入柜",
        instruction_en="Constant cold chain · Store promptly",
        base="#1E8CC9", deep="#13608C", strip="#0F4F75",
        ink_text=False, icon="cold", code="PSLABEL:COLD",
    ),
    Label(
        key="DRY", cn="防潮保存", en="KEEP DRY",
        instruction="防潮防湿 · 干燥存放",
        instruction_en="Keep dry · Store in a dry place",
        base="#2F6294", deep="#1D4368", strip="#173754",
        ink_text=False, icon="dry", code="PSLABEL:DRY",
    ),
    Label(
        key="NOSTACK", cn="禁止堆叠", en="DO NOT STACK",
        instruction="禁止叠压 · 单独平放",
        instruction_en="Do not stack · Lay flat separately",
        base="#D26A0B", deep="#8E4305", strip="#7A3904",
        ink_text=False, icon="nostack", code="PSLABEL:NOSTACK",
    ),
    Label(
        key="PRIORITY", cn="优先派送", en="PRIORITY",
        instruction="时效优先 · 优先中转",
        instruction_en="Time-critical · Priority transit",
        base="#7C3AED", deep="#5220B8", strip="#4719A6",
        ink_text=False, icon="priority", code="PSLABEL:PRIORITY",
    ),
    Label(
        key="SIGN", cn="需签收", en="SIGNATURE REQUIRED",
        instruction="收件人签收 · 核验身份",
        instruction_en="Recipient signature · Verify identity",
        base="#A63D7E", deep="#732957", strip="#63224B",
        ink_text=False, icon="sign", code="PSLABEL:SIGN",
    ),
    Label(
        key="SECURITY", cn="防拆封", en="TAMPER EVIDENT",
        instruction="封条完整 · 防拆防调包",
        instruction_en="Seal intact · Tamper evident",
        base="#A61C2C", deep="#6E0F1C", strip="#5A0B16",
        ink_text=False, icon="shield_lock", code="PSLABEL:SECURITY",
    ),
    Label(
        key="SHOCK", cn="防震", en="SHOCK SENSITIVE",
        instruction="精密防震 · 避免抛掷",
        instruction_en="Precision protection · Do not drop",
        base="#D99A1C", deep="#7A5006", strip="#6B4505",
        ink_text=True, icon="shock", code="PSLABEL:SHOCK",
    ),
    Label(
        key="INSURE", cn="保价件", en="INSURED",
        instruction="高额保价 · 专人交接",
        instruction_en="High-value insured · Dedicated handover",
        base="#1F8A4C", deep="#136033", strip="#0F5029",
        ink_text=False, icon="shield_check", code="PSLABEL:INSURE",
    ),
    # --- round-3 labels (tone per lead's final catalogue) ----------------------
    Label(
        key="SUN", cn="避光防晒", en="SUN PROTECTION",
        instruction="避光保存 · 防晒防褪色",
        instruction_en="Keep out of sunlight · Prevent fading",
        base="#EDB61E", deep="#7E5606", strip="#5E3F04",
        ink_text=True, icon="sun", code="PSLABEL:SUN",
    ),
    Label(
        key="GIFT", cn="礼品包装", en="GIFT WRAPPED",
        instruction="礼品包装 · 小心轻放",
        instruction_en="Gift wrapped · Handle with care",
        base="#CE4F82", deep="#8E2F58", strip="#7A2548",
        ink_text=False, icon="gift", code="PSLABEL:GIFT",
    ),
    Label(
        key="STATIC", cn="防静电", en="ESD PROTECTED",
        instruction="防静电 · 请勿裸手接触",
        instruction_en="ESD protected · Avoid direct contact",
        base="#3F3FB5", deep="#26247A", strip="#1E1D66",
        ink_text=False, icon="esd", code="PSLABEL:STATIC",
    ),
    Label(
        key="FOOD", cn="食品级", en="FOOD SAFE",
        instruction="食品接触 · 清洁防污",
        instruction_en="Food-safe · Clean & hygienic",
        base="#3C8A2C", deep="#245C17", strip="#1C4A11",
        ink_text=False, icon="leaf", code="PSLABEL:FOOD",
    ),
    Label(
        key="PERISH", cn="生鲜易腐", en="PERISHABLE",
        instruction="生鲜易腐 · 限时配送",
        instruction_en="Perishable · Deliver promptly",
        base="#0C8C99", deep="#075E68", strip="#064E57",
        ink_text=False, icon="thermo", code="PSLABEL:PERISH",
    ),
    Label(
        key="RETURN", cn="退货件", en="RETURN ITEM",
        instruction="退货件 · 单独核验",
        instruction_en="Return item · Verify separately",
        base="#BC5E25", deep="#773712", strip="#652D0E",
        ink_text=False, icon="return", code="PSLABEL:RETURN",
    ),
    Label(
        key="IDCHECK", cn="身份核验", en="ID CHECK",
        instruction="高值交付 · 核验身份",
        instruction_en="High-value delivery · Verify identity",
        base="#2846A8", deep="#182B6E", strip="#14245C",
        ink_text=False, icon="idcard", code="PSLABEL:IDCHECK",
    ),
    Label(
        key="HAZMAT", cn="危险品", en="HAZARDOUS GOODS",
        instruction="危险品类 · 隔离警示",
        instruction_en="Hazardous goods · Keep isolated",
        base="#DE3A1E", deep="#8E1F0A", strip="#7A1706",
        ink_text=False, icon="hazmat", code="PSLABEL:HAZMAT",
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
        """PDF names (kept stable across rounds) + canonical preview stem."""
        if self.key == "basic":
            return {
                "specs": "packaging-specs.pdf",
                "labels": "labels.pdf",
                "numeric": "numeric-cards.pdf",
                "all": "all-in-one.pdf",
            }
        p = self.key
        return {
            "specs": f"{p}-packaging-specs.pdf",
            "labels": f"{p}-labels.pdf",
            "numeric": f"{p}-numeric-cards.pdf",
            "all": f"{p}-all-in-one.pdf",
        }


KITS = [
    Kit(
        "basic", "L1", "基础物料包", "BASIC KIT",
        ("XS", "S", "PADDED", "TUBE", "M", "L", "XL", "XXL"),
        ("ELEC", "FRAGILE", "FLAMMABLE", "BATTERY", "LIQUID", "VALUABLE", "HEAVY", "ORIENT",
         "SUN", "GIFT"),
    ),
    Kit(
        "advanced", "L2", "进阶物料包", "ADVANCED KIT",
        ("XS", "S", "PADDED", "TUBE", "BAG", "DOC", "M", "L", "XL", "XXL", "COOL", "MEGA"),
        ("ELEC", "FRAGILE", "FLAMMABLE", "BATTERY", "LIQUID", "VALUABLE", "HEAVY", "ORIENT",
         "SUN", "GIFT", "COLD", "DRY", "NOSTACK", "PRIORITY", "STATIC", "FOOD"),
    ),
    Kit(
        "master", "L3", "大师物料包", "MASTER KIT",
        ("XS", "S", "PADDED", "TUBE", "BAG", "DOC", "M", "L", "XL", "XXL", "COOL", "CRATE", "HAZ",
         "GIFT", "LUX", "MEGA"),
        ("ELEC", "FRAGILE", "FLAMMABLE", "BATTERY", "LIQUID", "VALUABLE", "HEAVY", "ORIENT",
         "SUN", "GIFT", "COLD", "DRY", "NOSTACK", "PRIORITY", "STATIC", "FOOD",
         "SIGN", "SECURITY", "SHOCK", "INSURE", "PERISH", "RETURN", "IDCHECK", "HAZMAT"),
    ),
]
KIT_BY_KEY = {k.key: k for k in KITS}


def chunked(seq, n: int):
    return [list(seq[i:i + n]) for i in range(0, len(seq), n)]


def kit_pages(kit: Kit) -> dict:
    """Which items land on which A4 sheet.  2 columns x 4 rows for specs & labels."""
    return {
        "specs": chunked(kit.spec_keys, 8),
        "labels": chunked(kit.label_keys, 8),
        "numeric": [list(DIGITS)],
    }


def kit_sheet_counts(kit: Kit) -> dict:
    p = kit_pages(kit)
    return {
        "specs": len(p["specs"]),
        "labels": len(p["labels"]),
        "numeric": len(p["numeric"]),
        "all": len(p["specs"]) + len(p["labels"]) + len(p["numeric"]),
    }


def preview_stems(kit: Kit) -> dict:
    """Canonical preview names + legacy aliases.

    The 9 master previews are *vertical contact sheets* of every page of that
    kind (see make_previews); every page is also exported full-size as -pN.png.
    BASIC keeps its historical preview-specs/labels/numeric.png names as
    aliases of preview-basic-*.png, and its page files are also exposed under
    the old prefix (preview-specs-p1.png, preview-labels-p2.png, ...).
    """
    kit_prefix = "basic" if kit.key == "basic" else kit.key
    out = {}
    legacy_main = {"basic": {"specs": "preview-specs.png", "labels": "preview-labels.png", "numeric": "preview-numeric.png"}}
    legacy_page = {"basic": {"specs": "preview-specs", "labels": "preview-labels", "numeric": "preview-numeric"}}
    for kind in ("specs", "labels", "numeric"):
        stem = f"preview-{kit_prefix}-{kind}"
        pages = [f"{stem}-p{i}.png" for i in (1, 2, 3)]
        entry = {"main": f"{stem}.png", "page_stem": stem, "pages": pages,
                 "legacy_main": legacy_main.get(kit.key, {}).get(kind),
                 "legacy_pages": ([f"{legacy_page[kit.key][kind]}-p{i}.png" for i in (1, 2, 3)]
                                  if kit.key == "basic" else [])}
        out[kind] = entry
    return out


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


def icon_sun(c, cx, cy, col, badge_bg):
    """Radiant sun — keep away from direct sunlight."""
    c.saveState()
    circle(c, cx, cy, 2.55, fill=col)
    for k in range(8):
        ang = math.radians(k * 45.0)
        dx, dy = math.cos(ang), math.sin(ang)
        line(c, cx + dx * 3.75, cy + dy * 3.75, cx + dx * 5.55, cy + dy * 5.55, col, lw=1.18 * U, cap=1)
    c.restoreState()


def icon_gift(c, cx, cy, col, badge_bg):
    """Wrapped gift box with ribbon and bow — gift wrapping."""
    c.saveState()
    # bow loops (two petals above the lid)
    for sgn in (-1.0, 1.0):
        pb = c.beginPath()
        pb.moveTo(*_pt(cx + sgn * 0.25, cy - 3.55))
        pb.curveTo(*_pt(cx + sgn * 1.25, cy - 6.45), *_pt(cx + sgn * 4.45, cy - 6.15), *_pt(cx + sgn * 3.95, cy - 4.45))
        pb.curveTo(*_pt(cx + sgn * 3.65, cy - 3.25), *_pt(cx + sgn * 1.55, cy - 3.25), *_pt(cx + sgn * 0.25, cy - 3.55))
        pb.close()
        c.setFillColor(col)
        c.drawPath(pb, fill=1, stroke=0)
    # box body + lid
    rect(c, cx - 4.55, cy - 1.85, 9.10, 6.45, fill=col, r=0.55)
    rect(c, cx - 5.25, cy - 3.65, 10.50, 1.75, fill=col, r=0.5)
    # ribbon separation (cut lines either side of a centre band)
    rect(c, cx - 1.10, cy - 3.65, 2.20, 8.25, fill=badge_bg)
    rect(c, cx - 0.62, cy - 3.65, 1.24, 8.25, fill=col)
    # lid / body seam
    rect(c, cx - 4.55, cy - 1.98, 9.10, 0.38, fill=badge_bg)
    rect(c, cx - 0.62, cy - 1.98, 1.24, 0.38, fill=col)
    # knot
    circle(c, cx, cy - 4.28, 0.98, fill=col)
    c.restoreState()


def icon_esd(c, cx, cy, col, badge_bg):
    """Shield carrying a lightning bolt — ESD protected."""
    c.saveState()
    p = _shield_outline(c, cx, cy)
    c.setFillColor(col)
    c.drawPath(p, fill=1, stroke=0)
    bolt = [(0.95, -3.10), (-1.70, 0.15), (-0.32, 0.15), (-0.95, 3.05), (1.72, -0.42), (0.34, -0.42)]
    _polygon(c, [(cx + dx, cy + dy) for dx, dy in bolt], badge_bg)
    c.restoreState()


def icon_leaf(c, cx, cy, col, badge_bg):
    """Leaf with cut midrib and side veins — food safe / fresh."""
    c.saveState()
    p = c.beginPath()
    p.moveTo(*_pt(cx - 4.85, cy + 4.35))
    p.curveTo(*_pt(cx - 4.95, cy - 0.40), *_pt(cx - 1.55, cy - 4.55), *_pt(cx + 4.85, cy - 4.95))
    p.curveTo(*_pt(cx + 4.75, cy + 0.15), *_pt(cx + 1.15, cy + 4.45), *_pt(cx - 4.85, cy + 4.35))
    p.close()
    c.setFillColor(col)
    c.drawPath(p, fill=1, stroke=0)
    # stem
    line(c, cx - 4.75, cy + 4.30, cx - 5.65, cy + 5.25, col, lw=1.35 * U, cap=1)
    # midrib + side veins cut out in badge colour
    c.saveState()
    c.setStrokeColor(badge_bg)
    c.setLineCap(1)
    c.setLineJoin(1)
    c.setLineWidth(0.92 * U)
    pm = c.beginPath()
    pm.moveTo(*_pt(cx - 3.55, cy + 3.15))
    pm.lineTo(*_pt(cx + 3.35, cy - 3.65))
    c.drawPath(pm, stroke=1, fill=0)
    c.setLineWidth(0.74 * U)
    for (ax, ay, bx, by) in (
        (-1.55, 1.10, 0.25, 2.25), (-1.55, 1.10, -2.75, -0.45),
        (0.45, -0.80, 2.15, 0.35), (0.45, -0.80, -0.75, -2.35),
    ):
        pv = c.beginPath()
        pv.moveTo(*_pt(cx + ax, cy + ay))
        pv.lineTo(*_pt(cx + bx, cy + by))
        c.drawPath(pv, stroke=1, fill=0)
    c.restoreState()
    c.restoreState()


def icon_thermo(c, cx, cy, col, badge_bg):
    """Thermometer with scale ticks — temperature controlled / perishable."""
    c.saveState()
    rect(c, cx - 1.15, cy - 5.55, 2.30, 8.20, fill=col, r=1.15)
    circle(c, cx, cy + 3.60, 2.50, fill=col)
    # cut-out tube + bulb ring
    rect(c, cx - 0.50, cy - 4.00, 1.00, 5.40, fill=badge_bg, r=0.5)
    circle(c, cx, cy + 3.60, 1.42, fill=badge_bg)
    # mercury
    circle(c, cx, cy + 3.60, 0.78, fill=col)
    rect(c, cx - 0.30, cy - 1.55, 0.60, 4.55, fill=col, r=0.3)
    # ticks
    for (ty, tw) in ((-4.15, 1.15), (-2.45, 0.85), (-0.75, 1.15)):
        line(c, cx + 1.95, cy + ty, cx + 1.95 + tw, cy + ty, col, lw=0.90 * U, cap=1)
    c.restoreState()


def icon_return(c, cx, cy, col, badge_bg):
    """U-turn arrow pointing back — return item."""
    c.saveState()
    _polygon(c, [(cx - 5.45, cy - 1.35), (cx - 1.75, cy - 4.55), (cx - 1.75, cy + 1.85)], col)
    c.setStrokeColor(col)
    c.setLineWidth(2.35 * U)
    c.setLineCap(1)
    c.setLineJoin(1)
    pr = c.beginPath()
    pr.moveTo(*_pt(cx - 2.15, cy - 1.35))
    pr.lineTo(*_pt(cx + 1.20, cy - 1.35))
    pr.curveTo(*_pt(cx + 5.20, cy - 1.35), *_pt(cx + 5.20, cy + 3.95), *_pt(cx + 1.20, cy + 3.95))
    pr.lineTo(*_pt(cx - 3.05, cy + 3.95))
    c.drawPath(pr, stroke=1, fill=0)
    c.restoreState()


def icon_idcard(c, cx, cy, col, badge_bg):
    """ID card with portrait and data lines — identity check."""
    c.saveState()
    rect(c, cx - 5.35, cy - 3.95, 10.70, 7.90, fill=col, r=1.55)
    # portrait cut-out
    circle(c, cx - 2.45, cy - 1.05, 1.38, fill=badge_bg)
    ps = c.beginPath()
    ps.moveTo(*_pt(cx - 4.75, cy + 3.00))
    ps.curveTo(*_pt(cx - 4.75, cy + 0.80), *_pt(cx - 0.15, cy + 0.80), *_pt(cx - 0.15, cy + 3.00))
    ps.close()
    c.setFillColor(badge_bg)
    c.drawPath(ps, fill=1, stroke=0)
    # data lines (cut-outs)
    rect(c, cx + 0.15, cy - 1.95, 3.85, 0.98, fill=badge_bg, r=0.49)
    rect(c, cx + 0.15, cy - 0.15, 3.00, 0.98, fill=badge_bg, r=0.49)
    rect(c, cx + 0.15, cy + 1.65, 2.15, 0.98, fill=badge_bg, r=0.49)
    c.restoreState()


def icon_hazmat(c, cx, cy, col, badge_bg):
    """Warning octagon with an exclamation mark — hazardous goods."""
    c.saveState()
    R = 5.72
    pts = []
    for k in range(8):
        ang = math.radians(22.5 + 45.0 * k)
        pts.append((cx + R * math.cos(ang), cy + R * math.sin(ang)))
    _polygon(c, pts, col)
    rect(c, cx - 0.86, cy - 3.55, 1.72, 4.65, fill=badge_bg, r=0.86)
    circle(c, cx, cy + 2.68, 1.03, fill=badge_bg)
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
    "sun": icon_sun,
    "gift": icon_gift,
    "esd": icon_esd,
    "leaf": icon_leaf,
    "thermo": icon_thermo,
    "return": icon_return,
    "idcard": icon_idcard,
    "hazmat": icon_hazmat,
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
# Sheet 1 — packaging spec cards (2 columns x 4 rows on every sheet)
#   BASIC 8 -> 1 sheet; ADVANCED 12 -> 2 sheets (8 + 4); MASTER 16 -> 2 sheets (8 + 8)
# All kits share the same "ledger" card so the full 84.5 mm Code-128 band fits.
# ----------------------------------------------------------------------------
SPEC_COLS = 2
SPEC_ROWS_MAX = 4
SPEC_ROW_GAP = 5.0
SPEC_CARD_H = (PAGE_H - 2 * MARGIN - (SPEC_ROWS_MAX - 1) * SPEC_ROW_GAP) / SPEC_ROWS_MAX  # 65.5 mm
SPEC_BAND_H = 21.6
SPEC_STRIPE_H = 1.15
SPEC_BC_BAR_H = 14.2
SPEC_BC_BOTTOM_B = 7.25       # bars bottom, mm above the card bottom
# Row 3 (material) sits 0.6 mm higher than the old ledger so even the longest
# material strings keep a clear gap above the Code-128 quiet zone.
SPEC_ROW_B = (28.0, 35.0, 41.7)
SPEC_RULE_DY = 2.55
SPEC_FOOTER_RULE_B = 5.45     # hairline above the footer, mm above the card bottom
SPEC_FOOTER_B = 2.95          # footer baseline, mm above the card bottom

# Short final sheets (ADVANCED specs p2, BASIC labels p2) get an end-of-kit plaque.
END_PANEL_H = 42.0
END_PANEL_GAP = 9.0


def draw_end_panel(c, x, y, w, h, kit: Kit, kind: str, total: int, page_no: int, n_pages: int, shown: int):
    """Editorial "kit complete" plaque used on the short final sheet of a kit."""
    rect(c, x, y, w, h, fill=INK, r=2.6)
    rect(c, x + 2.4, y + 3.2, 1.25, h - 6.4, fill=AMBER, r=0.62)
    px = x + 8.6
    rx = x + w - 8.0

    # --- left: level monogram + completion headline ------------------------------
    level_w = text(c, px, y + 18.9, kit.level, "ArialBlack", 25.0, AMBER, tracking=0.5)
    div_x = px + max(level_w + 5.4, 20.0)
    line(c, div_x, y + 8.0, div_x, y + 24.6, "#2D3544", 0.6)

    if kind == "specs":
        head_cn = "包装规格卡已全部排完"
        head_en = f"ALL {total} PACKAGING SPEC CARDS PRINTED"
        unit_cn = "包装规格卡"
    else:
        head_cn = "运输标签已全部排完"
        head_en = f"ALL {total} SHIPPING LABELS PRINTED"
        unit_cn = "运输标签"
    hx = div_x + 5.6
    text(c, hx, y + 13.4, head_cn, "YaHeiBold", 14.0, WHITE, tracking=0.8)
    text(c, hx, y + 19.7, head_en, "SegoeSemi", 6.1, "#A7ADB9", tracking=1.35)

    # --- right: completion seal ---------------------------------------------------
    sx, sy = x + w - 22.6, y + 15.9
    circle(c, sx, sy, 8.5, stroke=AMBER, lw=0.95, stroke_alpha=0.92)
    circle(c, sx, sy, 7.1, stroke=AMBER, lw=0.45, stroke_alpha=0.42)
    for (ax, ay, bx, by) in ((sx - 3.55, sy + 0.15, sx - 1.05, sy + 2.75), (sx - 1.05, sy + 2.75, sx + 3.85, sy - 2.65)):
        line(c, ax, ay, bx, by, AMBER, lw=1.55 * U, cap=1)

    # --- lower band: kit identity / sheet mark / counts ---------------------------
    line(c, px, y + 26.2, rx, y + 26.2, "#2D3544", 0.55)
    text(c, px, y + 33.1, f"{kit.cn}  ·  {kit.en}  ·  {kit.level}", "YaHeiBold", 7.4, "#EDE8DD", tracking=0.45)
    text(c, rx, y + 33.1, f"SHEET {page_no:02d} / {n_pages:02d}", "ConsolasBold", 8.4, AMBER, align="right", tracking=0.6)
    counts = (f"全套 {total} 张{unit_cn}  ·  共 {n_pages} 页  ·  "
              f"本页 {shown} 张（第 {page_no} / {n_pages} 页）")
    text(c, px, y + 38.2, counts, "YaHei", 6.3, "#B9BEC9", tracking=0.35)
    text(c, rx, y + 38.2, "Aurora Warehouse · PACKFLOW", "SegoeSemi", 5.6, "#8E95A3", align="right", tracking=0.55)


def draw_spec_card(c, x, y, w, h, spec: Spec, idx: int, kit: Kit, n_specs: int, page_no: int, n_pages: int):
    """Ledger card shared by all kits: dark header (letter + names + tier meter),
    three data rows, full-size Code-128 on pure white and a kit-marked footer."""
    band_h, stripe_h = SPEC_BAND_H, SPEC_STRIPE_H
    rect(c, x, y, w, h, fill=WHITE)
    rect(c, x, y, w, band_h, fill=INK)
    rect(c, x, y + band_h, w, stripe_h, fill=AMBER)

    rx = x + w - 6.4

    # --- header: kit mark, card number, sheet number ------------------------------
    text(c, x + 6.2, y + 4.05, f"{kit.en}  ·  {kit.level}  ·  PACKAGING SPEC",
         "SegoeBold", 5.0, AMBER, tracking=1.15)
    text(c, rx, y + 4.05, f"NO. {idx + 1:02d} / {n_specs:02d}", "Consolas", 5.4, WHITE,
         align="right", tracking=0.45, alpha=0.74)
    text(c, rx, y + 7.15, f"SHEET {page_no:02d} / {n_pages:02d}", "Consolas", 4.6, WHITE,
         align="right", tracking=0.55, alpha=0.46)

    # --- giant size letter ---------------------------------------------------------
    letter_w = text(c, x + 6.0, y + 15.9, spec.letter, "ArialBlack", 30.0, AMBER, tracking=0.5)

    # --- Chinese name + English name (right aligned; English shrinks before crowding)
    cn_size, cn_tr = 17.5, 0.9
    cn_w = text_width(spec.cn, "YaHeiBold", cn_size, cn_tr) / U
    text(c, rx, y + 14.2, spec.cn, "YaHeiBold", cn_size, WHITE, align="right", tracking=cn_tr)
    if x + 6.0 + letter_w > rx - cn_w - 4.0:
        raise ValueError(f"size letter collides with CN name on {kit.key}/{spec.letter}: "
                         f"{x + 6.0 + letter_w:.1f} > {rx - cn_w - 4.0:.1f}")

    en_size = 5.8
    for cand in (6.8, 6.6, 6.4, 6.2, 6.0, 5.8):
        if text_width(spec.en, "SegoeBold", cand, 1.5) / U <= 33.5:
            en_size = cand
            break
    en_w = text_width(spec.en, "SegoeBold", en_size, 1.5) / U
    text(c, rx, y + 20.35, spec.en, "SegoeBold", en_size, AMBER, align="right", tracking=1.5)
    en_start = rx - en_w

    # --- tier meter: one segment per spec in this kit, filled up to this card -------
    tier_txt = f"SIZE TIER {idx + 1:02d} / {n_specs:02d}"
    tier_w = text_width(tier_txt, "SegoeSemi", 4.8, 0.8) / U
    if n_specs <= 8:
        seg_w, seg_gap = 3.40, 0.80
    else:
        seg_w, seg_gap = 1.30, 0.42
    mx, my = x + 6.4, y + 18.55
    for k in range(n_specs):
        rect(c, mx + k * (seg_w + seg_gap), my, seg_w, 1.05,
             fill=AMBER if k <= idx else WHITE, alpha=1.0 if k <= idx else 0.22)
    tx = mx + n_specs * seg_w + (n_specs - 1) * seg_gap + 2.2
    tier_end = tx + tier_w
    if tier_end > en_start - 1.5:
        raise ValueError(f"tier meter collides with EN name on {kit.key}/{spec.letter}: "
                         f"tier_end={tier_end:.1f}, en_start={en_start:.1f}")
    text(c, tx, y + 19.35, tier_txt, "SegoeSemi", 4.8, "#A7ADB9", tracking=0.8)

    # --- data rows: label left, value right ----------------------------------------
    vx = x + w - 6.5
    rows = (("内径尺寸", "INNER DIMENSIONS"), ("限重", "MAX LOAD"), ("材质", "MATERIAL"))
    for ri, (cn, en) in enumerate(rows):
        lt = y + SPEC_ROW_B[ri]
        rect(c, x + 7.0, lt - 1.55, 1.05, 1.05, fill=AMBER)
        lw_mm = text(c, x + 9.9, lt, cn, "YaHeiBold", 6.3, INK, tracking=0.4)
        en_label = f"/ {en}"
        text(c, x + 9.9 + lw_mm + 1.5, lt - 0.05, en_label, "SegoeSemi", 4.9, FAINT, tracking=1.0)
        label_end = x + 9.9 + lw_mm + 1.5 + text_width(en_label, "SegoeSemi", 4.9, 1.0) / U
        avail = vx - label_end - 3.8
        if ri == 0:
            rich_line(c, vx, lt, [(spec.dims, "SegoeBold", 11.4, INK, 0.3),
                                  (" cm", "Segoe", 6.9, MUTED, 0.4)], align="right", gap=1.4)
        elif ri == 1:
            rich_line(c, vx, lt, [(spec.load, "SegoeBold", 11.4, INK, 0.3),
                                  (" kg", "Segoe", 6.9, MUTED, 0.4)], align="right", gap=1.4)
        else:
            size = 8.2
            for cand in (10.6, 10.2, 9.8, 9.4, 9.0, 8.6, 8.2, 7.8, 7.4):
                if text_width(spec.material, "YaHeiBold", cand, 0.4) / U <= avail:
                    size = cand
                    break
            if text_width(spec.material, "YaHeiBold", size, 0.4) / U > avail:
                raise ValueError(f"material too wide on {kit.key}/{spec.letter}: {spec.material}")
            text(c, vx, lt, spec.material, "YaHeiBold", size, INK, align="right", tracking=0.4)
        if ri < 2:
            line(c, x + 6.9, lt + SPEC_RULE_DY, x + w - 6.5, lt + SPEC_RULE_DY, HAIR, 0.55)

    # --- barcode: identical 84.5 mm band on pure white -----------------------------
    band_x = x + (w - BC_BAND_W) / 2.0
    bars_top = y + h - SPEC_BC_BOTTOM_B - SPEC_BC_BAR_H
    draw_code128(c, band_x, bars_top, BC_BAND_W, SPEC_BC_BAR_H, spec.code, quiet_modules=BC_QUIET)

    # --- footer ---------------------------------------------------------------------
    line(c, x + 7.0, y + h - SPEC_FOOTER_RULE_B, x + w - 7.0, y + h - SPEC_FOOTER_RULE_B, HAIR, 0.55)
    rect(c, x + 7.0, y + h - SPEC_FOOTER_B - 1.55, 1.12, 1.12, fill=AMBER)
    text(c, x + 9.5, y + h - SPEC_FOOTER_B, f"PACKFLOW · {kit.cn} · 包装规格卡", "YaHeiBold", 5.4, INK, tracking=0.35)
    text(c, x + w - 7.0, y + h - SPEC_FOOTER_B, "Aurora Warehouse · PACKFLOW", "SegoeSemi", 5.3, MUTED,
         align="right", tracking=0.55)

    draw_cut_edges(c, two_tier_cut_edges(x, y, w, h, band_h=band_h + stripe_h, band_light=CUT_LIGHT))


def draw_specs_page(c, kit=None, page_idx: int = 0):
    kit = kit or KITS[0]
    page_bg(c)
    pages = kit_pages(kit)["specs"]
    page = pages[page_idx]
    n_all, n_pages = len(kit.spec_keys), len(pages)
    rows_n = (len(page) + 1) // 2
    base_idx = page_idx * 8

    if rows_n == SPEC_ROWS_MAX:
        top, panel_y = MARGIN, None
    else:
        rows_h = rows_n * SPEC_CARD_H + (rows_n - 1) * SPEC_ROW_GAP
        block_h = rows_h + END_PANEL_GAP + END_PANEL_H
        top = MARGIN + (PAGE_H - 2 * MARGIN - block_h) / 2.0
        panel_y = top + rows_h + END_PANEL_GAP

    for pos, key in enumerate(page):
        idx = base_idx + pos
        col, row = pos % 2, pos // 2
        x = MARGIN + col * (SPEC_W + GAP_X)
        y = top + row * (SPEC_CARD_H + SPEC_ROW_GAP)
        draw_spec_card(c, x, y, SPEC_W, SPEC_CARD_H, ALL_SPECS[key], idx, kit, n_all, page_idx + 1, n_pages)

    for row in range(rows_n - 1):
        gy = top + row * (SPEC_CARD_H + SPEC_ROW_GAP) + SPEC_CARD_H + SPEC_ROW_GAP / 2.0
        draw_gutter_caption(c, gy + 0.74, size=4.9)

    if panel_y is not None:
        draw_end_panel(c, MARGIN, panel_y, PAGE_W - 2 * MARGIN, END_PANEL_H, kit, "specs",
                       n_all, page_idx + 1, n_pages, len(page))


# ----------------------------------------------------------------------------
# Sheet 2 — shipping labels (2 columns x 4 rows on every sheet)
#   BASIC 10 -> 2 sheets (8 + 2); ADVANCED 16 -> 2 sheets (8 + 8); MASTER 24 -> 3 sheets (8 + 8 + 8)
# Every kit keeps the premium full-bleed label: colour band with a vector
# pictogram, bilingual name, handling instruction and the full 84.5 mm barcode.
# ----------------------------------------------------------------------------
LABEL_BAND_H = 27.0
LABEL_STRIP_H = 1.3
LABEL_BC_BAR_H = 14.6
LABEL_BC_BOTTOM_B = 7.1       # bars bottom, mm above the card bottom
LABEL_ICON_SCALE = 0.74
LABEL_ROW_GAP = 4.0
LABEL_ROWS_MAX = 4
LABEL_CARD_H = (PAGE_H - 2 * MARGIN - (LABEL_ROWS_MAX - 1) * LABEL_ROW_GAP) / LABEL_ROWS_MAX  # 66.25 mm


def draw_label_card(c, x, y, w, h, lab: Label, idx: int, kit: Kit, n_labels: int, page_no: int, n_pages: int):
    """Premium shipping label shared by all kits (92.5 x 66.25 mm)."""
    base = HexColor(lab.base)
    deep = HexColor(lab.deep)
    strip = HexColor(lab.strip)
    ink_text = lab.ink_text
    fg = INK if ink_text else WHITE
    fg_soft = HexColor("#3B3528") if ink_text else WHITE
    band_h, strip_h = LABEL_BAND_H, LABEL_STRIP_H
    rx = x + w - 6.6

    rect(c, x, y, w, h, fill=WHITE)
    rect(c, x, y, w, band_h, fill=base)
    rect(c, x, y + band_h, w, strip_h, fill=strip)

    # --- top meta: kit mark (left) / label + sheet numbers (right) -----------------
    text(c, x + 6.6, y + 4.7, f"{kit.en}  ·  {kit.level}  ·  SHIPPING LABEL", "SegoeBold", 5.2, fg, tracking=1.45)
    text(c, rx, y + 4.72, f"LABEL {idx + 1:02d} / {n_labels:02d}", "Consolas", 5.6, fg_soft,
         align="right", tracking=0.55, alpha=0.84)
    sh_w = text(c, rx, y + 8.15, f"SHEET {page_no:02d} / {n_pages:02d}", "Consolas", 4.6, fg_soft,
                align="right", tracking=0.55, alpha=0.64)
    stack_left = rx - sh_w

    # --- pictogram badge ------------------------------------------------------------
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

    # --- bilingual title (short names get a larger cut) ------------------------------
    if len(lab.cn) <= 2:
        tw = text(c, x + 23.6, y + 16.3, lab.cn, "YaHeiBold", 26.5, fg, tracking=1.2)
        ew = text(c, x + 23.8, y + 21.6, lab.en, "SegoeBold", 7.8, fg, tracking=1.65)
    else:
        tw = text(c, x + 23.4, y + 15.9, lab.cn, "YaHeiBold", 20.5, fg, tracking=0.9)
        ew = text(c, x + 23.6, y + 21.3, lab.en, "SegoeBold", 7.8, fg, tracking=1.65)
    if x + 23.6 + max(tw, ew) > stack_left - 2.0:
        raise ValueError(f"label title collides with sheet stack on {kit.key}/{lab.key}: "
                         f"{x + 23.6 + max(tw, ew):.1f} > {stack_left - 2.0:.1f}")

    # --- handling instruction on white ------------------------------------------------
    iy = y + band_h + strip_h
    rect(c, x + 7.0, iy + 4.05, 1.12, 1.12, fill=deep)
    rich_line(c, x + 10.2, iy + 5.2,
              [("HANDLING INSTRUCTION", "SegoeBold", 5.0, deep, 1.25),
               ("· 操作提示", "YaHeiBold", 5.35, deep, 0.8)],
              gap=1.2)
    cw = text(c, x + 7.0, iy + 10.3, lab.instruction, "YaHeiBold", 12.2, INK, tracking=0.55)
    ew2 = text(c, x + 7.0, iy + 14.3, lab.instruction_en, "SegoeSemi", 6.2, MUTED, tracking=0.4)
    if x + 7.0 + cw > rx - 1.0 or x + 7.0 + ew2 > rx - 1.0:
        raise ValueError(f"label instruction overflows on {kit.key}/{lab.key}: "
                         f"cn_end={x + 7.0 + cw:.1f}, en_end={x + 7.0 + ew2:.1f}, limit={rx - 1.0:.1f}")

    # --- barcode: 84.5 mm band on pure white (72.5 mm of bars for the longest payload)
    band_x = x + (w - BC_BAND_W) / 2.0
    bars_top_t = h - LABEL_BC_BOTTOM_B - LABEL_BC_BAR_H
    draw_code128(c, band_x, y + bars_top_t, BC_BAND_W, LABEL_BC_BAR_H, lab.code, quiet_modules=BC_QUIET)

    # --- footer -------------------------------------------------------------------------
    footer_t = h - 3.2
    line(c, x + 7.0, y + h - 6.0, x + w - 7.0, y + h - 6.0, HAIR, 0.55)
    rect(c, x + 7.0, y + footer_t - 1.55, 1.1, 1.1, fill=base if not ink_text else INK)
    lw = text(c, x + 9.4, y + footer_t, f"PACKFLOW · {kit.cn} · 运输标签", "YaHeiBold", 5.3, INK, tracking=0.35)
    rw = text(c, x + w - 7.0, y + footer_t, "Aurora Warehouse · PACKFLOW", "SegoeSemi", 5.2, MUTED,
              align="right", tracking=0.5)
    if x + 9.4 + lw > x + w - 7.0 - rw - 2.2:
        raise ValueError(f"label footer collides on {kit.key}/{lab.key}")

    # --- dashed cut guide -----------------------------------------------------------------
    band_light = INK if ink_text else CUT_LIGHT
    edges = two_tier_cut_edges(x, y, w, h, band_h=band_h, band_light=band_light,
                               strip_h=strip_h, strip_light=CUT_LIGHT)
    draw_cut_edges(c, edges)


def draw_labels_page(c, kit=None, page_idx: int = 0):
    kit = kit or KITS[0]
    page_bg(c)
    pages = kit_pages(kit)["labels"]
    page = pages[page_idx]
    n_all, n_pages = len(kit.label_keys), len(pages)
    rows_n = (len(page) + 1) // 2
    base_idx = page_idx * 8

    if rows_n == LABEL_ROWS_MAX:
        top, panel_y = MARGIN, None
    else:
        rows_h = rows_n * LABEL_CARD_H + (rows_n - 1) * LABEL_ROW_GAP
        block_h = rows_h + END_PANEL_GAP + END_PANEL_H
        top = MARGIN + (PAGE_H - 2 * MARGIN - block_h) / 2.0
        panel_y = top + rows_h + END_PANEL_GAP

    for pos, key in enumerate(page):
        idx = base_idx + pos
        col, row = pos % 2, pos // 2
        x = MARGIN + col * (LABEL_W + GAP_X)
        y = top + row * (LABEL_CARD_H + LABEL_ROW_GAP)
        draw_label_card(c, x, y, LABEL_W, LABEL_CARD_H, ALL_LABELS[key], idx, kit, n_all, page_idx + 1, n_pages)

    for row in range(rows_n - 1):
        gy = top + row * (LABEL_CARD_H + LABEL_ROW_GAP) + LABEL_CARD_H + LABEL_ROW_GAP / 2.0
        draw_gutter_caption(c, gy + 0.66, size=5.2)

    if panel_y is not None:
        draw_end_panel(c, MARGIN, panel_y, PAGE_W - 2 * MARGIN, END_PANEL_H, kit, "labels",
                       n_all, page_idx + 1, n_pages, len(page))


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


def draw_numeric_page(c, kit=None, page_idx: int = 0):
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
        counts = kit_sheet_counts(kit)
        tag = f"{kit.cn}（{kit.en} {kit.level}）"
        subj = f"Print-ready A4 materials for the PackFlow packing/sorting workstation game — {kit.en} {kit.level}"
        spec_drawers = [(draw_specs_page, kit, i) for i in range(counts["specs"])]
        label_drawers = [(draw_labels_page, kit, i) for i in range(counts["labels"])]
        num_drawers = [(draw_numeric_page, kit, 0)]
        plan += [
            dict(kit=kit, kind="specs", filename=f["specs"],
                 title=f"PackFlow · {tag} · 包装规格卡 / Packaging Specs ({counts['specs']} pages, A4)",
                 subject=subj, drawers=spec_drawers),
            dict(kit=kit, kind="labels", filename=f["labels"],
                 title=f"PackFlow · {tag} · 运输标签 / Shipping Labels ({counts['labels']} pages, A4)",
                 subject=subj, drawers=label_drawers),
            dict(kit=kit, kind="numeric", filename=f["numeric"],
                 title=f"PackFlow · {tag} · 数字确认卡 / Numeric Cards 0–9 (1 page, A4)",
                 subject=subj, drawers=num_drawers),
            dict(kit=kit, kind="all", filename=f["all"],
                 title=f"PackFlow · {tag} · 打印总集 / All-in-One Print Pack ({counts['all']} pages, A4)",
                 subject=subj, drawers=spec_drawers + label_drawers + num_drawers),
        ]
    return plan


def make_pdf(path: Path, drawers, title: str, subject: str):
    c = canvas.Canvas(str(path), pagesize=(PAGE_W * U, PAGE_H * U), pageCompression=1)
    c.setTitle(title)
    c.setAuthor("Aurora Warehouse · PackFlow")
    c.setSubject(subject)
    c.setCreator("PackFlow print generator (reportlab)")
    c.setKeywords("PackFlow, Aurora Warehouse, Code 128, barcode, A4, printable, 包装分拣")
    for drawer, kit, page_idx in drawers:
        drawer(c, kit, page_idx)
        c.showPage()
    c.save()


def build_pdfs():
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    built = []
    for item in pdf_plan():
        path = OUT_DIR / item["filename"]
        make_pdf(path, item["drawers"], item["title"], item["subject"])
        built.append(path)
    return built


# ----------------------------------------------------------------------------
# Verification
# ----------------------------------------------------------------------------
import zxingcpp  # noqa: E402  (imported after fitz check for a clearer error)
from pypdf import PdfReader  # noqa: E402

PREVIEW_WIDTH = 1320
PREVIEW_PAGE_H = 1867
BAND_TOP_GAP = 6
BAND_INNER_H = 44
BAND_BOTTOM_GAP = 6
BAND_TOTAL_H = BAND_TOP_GAP + BAND_INNER_H + BAND_BOTTOM_GAP   # 56 px between stitched pages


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
        pg = kit_pages(kit)
        spec_pages = [[ALL_SPECS[k].code for k in page] for page in pg["specs"]]
        label_pages = [[ALL_LABELS[k].code for k in page] for page in pg["labels"]]
        num_pages = [list(DIGIT_CODES)]
        if item["kind"] == "specs":
            return spec_pages
        if item["kind"] == "labels":
            return label_pages
        if item["kind"] == "numeric":
            return num_pages
        return spec_pages + label_pages + num_pages
    raise KeyError(pdf_name)


KIND_CN = {"specs": "包装规格卡", "labels": "运输标签", "numeric": "数字确认卡", "all": "打印总集"}
KIND_EN = {"specs": "PACKAGING SPECS", "labels": "SHIPPING LABELS", "numeric": "NUMERIC CARDS", "all": "ALL-IN-ONE"}


def required_visible_strings(kit: Kit, kind: str):
    """Human-facing strings that must really be present in the PDF text layer."""
    req = []
    pg = kit_pages(kit)
    if kind in ("specs", "all"):
        n = len(kit.specs)
        for i, s in enumerate(kit.specs):
            req += [s.letter, s.cn, s.en, s.dims, s.material,
                    f"NO. {i + 1:02d} / {n:02d}", f"SIZE TIER {i + 1:02d} / {n:02d}"]
        for pi in range(len(pg["specs"])):
            req += [f"SHEET {pi + 1:02d} / {len(pg['specs']):02d}"]
        req += [f"PACKFLOW · {kit.cn} · 包装规格卡", f"{kit.en} · {kit.level} · PACKAGING SPEC",
                "INNER DIMENSIONS", "MAX LOAD", "Aurora Warehouse · PACKFLOW"]
        if any(len(page) < 8 for page in pg["specs"]):
            req += ["包装规格卡已全部排完", f"ALL {n} PACKAGING SPEC CARDS PRINTED", f"全套 {n} 张包装规格卡"]
    if kind in ("labels", "all"):
        n = len(kit.labels)
        for i, l in enumerate(kit.labels):
            req += [l.cn, l.en, l.instruction, l.instruction_en, f"LABEL {i + 1:02d} / {n:02d}"]
        for pi in range(len(pg["labels"])):
            req += [f"SHEET {pi + 1:02d} / {len(pg['labels']):02d}"]
        req += [f"PACKFLOW · {kit.cn} · 运输标签", f"{kit.en} · {kit.level} · SHIPPING LABEL",
                "HANDLING INSTRUCTION", "Aurora Warehouse · PACKFLOW"]
        if any(len(page) < 8 for page in pg["labels"]):
            req += ["运输标签已全部排完", f"ALL {n} SHIPPING LABELS PRINTED", f"全套 {n} 张运输标签"]
    if kind in ("numeric", "all"):
        for i in range(10):
            req += [numeric_pill_text(kit, i)]
        num_footer = "PACKFLOW · 数字确认卡" if kit.key == "basic" else f"PACKFLOW · {kit.cn} · 数字确认卡"
        req += ["数字确认码", num_footer, "SCAN TO VERIFY", "DIGIT CONFIRMATION",
                "Aurora Warehouse · PACKFLOW"]
    # de-duplicate while keeping order
    seen = set()
    uniq = []
    for t in req:
        if t not in seen:
            seen.add(t)
            uniq.append(t)
    return uniq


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
                 "kit": kit.key, "kind": kind, "filename": pdf_name}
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


# ----------------------------------------------------------------------------
# Preview PNGs — full-size page images + vertical contact sheets per kit
# ----------------------------------------------------------------------------
_PIL_FONTS = {}


def _pil_font(key: str, size: int):
    cache_key = (key, size)
    if cache_key not in _PIL_FONTS:
        from PIL import ImageFont
        files = {"bold": "segoeuib.ttf", "semi": "seguisb.ttf", "reg": "segoeui.ttf",
                 "cn_bold": "msyhbd.ttc", "cn_reg": "msyh.ttc", "mono_bold": "consolab.ttf"}
        _PIL_FONTS[cache_key] = ImageFont.truetype(str(FONT_DIR / files[key]), size)
    return _PIL_FONTS[cache_key]


def draw_sheet_band(img: Image.Image, y: int, kit: Kit, kind: str, page_no: int, n_pages: int):
    """Ink separator strip between stitched preview pages: amber rule + sheet caption."""
    from PIL import ImageDraw
    draw = ImageDraw.Draw(img)
    W = img.width
    total = BAND_TOTAL_H
    draw.rectangle([0, y, W, y + total - 1], fill="#10151F")
    draw.rectangle([0, y + BAND_TOP_GAP, W, y + BAND_TOP_GAP + 2], fill="#F2A93B")
    cy = y + BAND_TOP_GAP + 2 + (BAND_INNER_H - 2) // 2 + 1
    x = 38
    runs = [
        (f"SHEET {page_no:02d} / {n_pages:02d}", "bold", 21, "#F2A93B"),
        ("    ", None, 0, None),
        (f"{kit.en}  ·  {kit.level}", "bold", 19, "#FAF7F1"),
        ("   /   ", "reg", 18, "#7C8494"),
        (KIND_EN[kind], "semi", 18, "#E9E3D6"),
        ("   ·   ", "cn_bold", 17, "#7C8494"),
        (KIND_CN[kind], "cn_bold", 18, "#E9E3D6"),
    ]
    for txt, key, size, col in runs:
        if key is None:
            x += 18
            continue
        font = _pil_font(key, size)
        draw.text((x, cy), txt, font=font, fill=col, anchor="lm")
        x += draw.textlength(txt, font=font)
    right = "Aurora Warehouse · PACKFLOW"
    rf = _pil_font("reg", 16)
    rw = draw.textlength(right, font=rf)
    if x + 24 > W - 38 - rw:
        raise ValueError(f"preview band caption too wide for {kit.key}/{kind}: {x:.0f} > {W - 38 - rw:.0f}")
    draw.text((W - 38, cy), right, font=rf, fill="#939AA8", anchor="rm")


def probe_preview(img: Image.Image, path: Path, kit: Kit, kind: str, source_pdf: str, exp, role: str):
    """Stats + zxing decode for one saved preview PNG."""
    import numpy as np
    chk = Image.open(path).convert("RGB")
    arr = np.asarray(chk).astype("float32")
    gray = arr.mean(axis=2)
    diff = abs(arr - arr[0, 0]).max(axis=2)
    mask = diff > 12
    non_paper = float(mask.mean())
    stats = {
        "kit": kit.key,
        "kind": kind,
        "role": role,
        "source_pdf": source_pdf,
        "width": chk.width,
        "height": chk.height,
        "bytes": path.stat().st_size,
        "mean_luma": round(float(gray.mean()), 2),
        "std_luma": round(float(gray.std()), 2),
        "non_paper_fraction": round(non_paper, 4),
        "distinct_colors_sampled": len({tuple(int(v) for v in px) for px in arr[::17, ::17].reshape(-1, 3)}),
        "expected_barcodes": len(exp),
        "decode_at_preview_scale": [r["text"] for r in decode_image(chk)],
        "preview_width_ok": 1200 <= chk.width <= 1400,
        "non_blank": bool(gray.std() > 8.0 and non_paper > 0.08 and len({tuple(int(v) for v in px) for px in arr[::17, ::17].reshape(-1, 3)}) > 50),
    }
    stats["preview_decode_all_ok"] = sorted(stats["decode_at_preview_scale"]) == sorted(exp)
    if role == "page":
        ys, xs = np.where(mask)
        px_per_mm = chk.width / PAGE_W
        bbox_mm = [
            round(float(xs.min()) / px_per_mm, 2),
            round(float(ys.min()) / px_per_mm, 2),
            round(float(xs.max() + 1) / px_per_mm, 2),
            round(float(ys.max() + 1) / px_per_mm, 2),
        ]
        stats["ink_bbox_mm"] = bbox_mm
        stats["ink_inside_margins"] = bool(bbox_mm[0] >= 9.0 and bbox_mm[1] >= 9.0
                                           and bbox_mm[2] <= PAGE_W - 9.0 and bbox_mm[3] <= PAGE_H - 9.0)
        stats["size_ok"] = (chk.width == PREVIEW_WIDTH and chk.height == PREVIEW_PAGE_H)
    else:
        stats["ink_bbox_mm"] = None
        stats["ink_inside_margins"] = True   # not applicable: the ink band bleeds to the sheet edge between pages
        stats["size_ok"] = (chk.width == PREVIEW_WIDTH)
    return stats


def make_previews():
    """Export full-size page previews (-pN.png) and vertical contact-sheet mains.

    * Every page of every single-kind PDF becomes `preview-<kit>-<kind>-pN.png`
      (1320 px wide, 1867 px tall) and must decode all of its own barcodes.
    * The nine published `preview-<kit>-<kind>.png` mains are vertical contact
      sheets of every page of that kind, separated by a 56 px ink band that
      names the kit, the kind and "SHEET xx / yy".
    * BASIC keeps the historical `preview-specs/labels/numeric.png` names as
      byte-identical aliases of `preview-basic-*`, plus legacy page aliases
      `preview-specs-p1.png`, `preview-labels-p1/p2.png`, `preview-numeric-p1.png`.
    """
    info = {}
    failures = []
    for kit in KITS:
        f = kit.filenames()
        stems = preview_stems(kit)
        for kind in ("specs", "labels", "numeric"):
            pdf_name = f[kind]
            exp_pages = expected_pages(pdf_name)
            doc = fitz.open(str(OUT_DIR / pdf_name))
            page_imgs = []
            for page in doc:
                zoom = PREVIEW_WIDTH / page.rect.width
                pix = page.get_pixmap(matrix=fitz.Matrix(zoom, zoom), alpha=False, colorspace=fitz.csRGB)
                img = Image.frombytes("RGB", (pix.width, pix.height), pix.samples)
                page_imgs.append(img)
            doc.close()
            if len(page_imgs) != len(exp_pages):
                failures.append(f"{kit.key}/{kind}: rendered {len(page_imgs)} preview pages but expected {len(exp_pages)}")
            # --- full-size page PNGs ---------------------------------------------------
            page_files = []
            for pi, img in enumerate(page_imgs):
                cname = stems[kind]["pages"][pi]
                img.save(OUT_DIR / cname, "PNG", optimize=True)
                page_files.append(cname)
                stats = probe_preview(img, OUT_DIR / cname, kit, kind, pdf_name, exp_pages[pi], role="page")
                stats["pdf_page"] = pi + 1
                info[cname] = stats
                if not stats["size_ok"]:
                    failures.append(f"{cname}: page image is {stats['width']}x{stats['height']} (expected 1320x1867)")
                if not stats["preview_decode_all_ok"]:
                    failures.append(f"{cname}: decode mismatch at preview scale: got {stats['decode_at_preview_scale']}, expected {exp_pages[pi]}")
                if not stats["non_blank"]:
                    failures.append(f"{cname}: blank/near-blank preview page")
                if not stats["ink_inside_margins"]:
                    failures.append(f"{cname}: ink outside safe margins: bbox={stats['ink_bbox_mm']}mm")
                if kit.key == "basic":
                    lname = stems[kind]["legacy_pages"][pi]
                    Image.open(OUT_DIR / cname).save(OUT_DIR / lname, "PNG", optimize=True)
                    legacy = dict(stats)
                    legacy["alias_of"] = cname
                    legacy["role"] = "page_legacy_alias"
                    info[lname] = legacy
            # --- contact sheet (main preview) ------------------------------------------
            if len(page_imgs) == 1:
                stitched = page_imgs[0].copy()
            else:
                total_h = sum(im.height for im in page_imgs) + BAND_TOTAL_H * (len(page_imgs) - 1)
                stitched = Image.new("RGB", (PREVIEW_WIDTH, total_h), (16, 21, 31))
                yy = 0
                for pi, im in enumerate(page_imgs):
                    stitched.paste(im, (0, yy))
                    yy += im.height
                    if pi < len(page_imgs) - 1:
                        draw_sheet_band(stitched, yy, kit, kind, pi + 1, len(page_imgs))
                        yy += BAND_TOTAL_H
            mname = stems[kind]["main"]
            stitched.save(OUT_DIR / mname, "PNG", optimize=True)
            exp_flat = [c for e in exp_pages for c in e]
            mstats = probe_preview(stitched, OUT_DIR / mname, kit, kind, pdf_name, exp_flat, role="contact_sheet")
            mstats["pages"] = len(page_imgs)
            mstats["page_order"] = page_files
            mstats["page_heights"] = [im.height for im in page_imgs]
            mstats["separator_px"] = BAND_TOTAL_H
            info[mname] = mstats
            if not mstats["preview_decode_all_ok"]:
                failures.append(f"{mname}: contact-sheet decode mismatch: got {mstats['decode_at_preview_scale']}, expected {exp_flat}")
            if not mstats["non_blank"]:
                failures.append(f"{mname}: blank/near-blank contact sheet")
            if not mstats["preview_width_ok"]:
                failures.append(f"{mname}: width {mstats['width']} outside 1200–1400")
            if kit.key == "basic":
                lname = stems[kind]["legacy_main"]
                Image.open(OUT_DIR / mname).save(OUT_DIR / lname, "PNG", optimize=True)
                legacy = dict(mstats)
                legacy["alias_of"] = mname
                legacy["role"] = "contact_sheet_legacy_alias"
                info[lname] = legacy
    return info, failures


def camera_simulation():
    """Extra robustness evidence: decode every page of every single-kind PDF under a 'phone photo' degrade."""
    from PIL import ImageEnhance  # noqa: F401
    import io
    import numpy as np

    sim = {}
    failures = []
    sim_desc = ("150 DPI raster per page → rotate +2.6° → Gaussian blur 0.75px → "
                "brightness 0.93+6 → gaussian noise σ3.2 → JPEG q72")
    for item in pdf_plan():
        if item["kind"] == "all":
            continue
        kit, kind, pdf_name = item["kit"], item["kind"], item["filename"]
        doc = fitz.open(str(OUT_DIR / pdf_name))
        exp_pages = expected_pages(pdf_name)
        pages_out = []
        all_texts, all_exp, all_missing = [], [], []
        for pi, page in enumerate(doc):
            img = rasterize(page, 150)
            exp = exp_pages[pi]
            rng = np.random.default_rng(7)
            rot = img.rotate(2.6, resample=Image.BICUBIC, expand=True, fillcolor=(250, 247, 241))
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
            buf = io.BytesIO()
            degraded.save(buf, "JPEG", quality=72)
            buf.seek(0)
            jpg = Image.open(buf).convert("RGB")
            texts = [r["text"] for r in decode_image(jpg)]
            ok = sorted(texts) == sorted(exp)
            missing = sorted(set(exp) - set(texts))
            pages_out.append({"page": pi + 1, "expected_count": len(exp), "decoded_count": len(texts),
                              "decoded": texts, "all_decoded": ok, "missing": missing})
            all_texts += texts
            all_exp += exp
            all_missing += missing
            if not ok:
                failures.append(f"{pdf_name} p{pi + 1}: camera-simulation decode mismatch: got {texts}, expected {exp}")
        doc.close()
        sim[pdf_name] = {
            "kit": kit.key,
            "kind": kind,
            "description": sim_desc,
            "pages": len(exp_pages),
            "expected_count": len(all_exp),
            "decoded_count": len(all_texts),
            "decoded": all_texts,
            "all_decoded": all(p["all_decoded"] for p in pages_out),
            "missing": sorted(set(all_missing)),
            "page_detail": pages_out,
        }
    return sim, failures


def build_manifest(pdf_report, preview_report):
    """Authoritative catalogue + file/page manifest for the web layer and docs."""
    spec_cat = {}
    for s in ALL_SPECS.values():
        spec_cat[s.letter] = {"code": s.code, "letter": s.letter, "cn": s.cn, "en": s.en,
                              "dims_cm": s.dims, "load_kg": s.load, "material": s.material}
    label_cat = {}
    for l in ALL_LABELS.values():
        label_cat[l.key] = {"code": l.code, "key": l.key, "cn": l.cn, "en": l.en,
                            "instruction": l.instruction, "instruction_en": l.instruction_en,
                            "color": {"base": l.base, "deep": l.deep, "strip": l.strip, "ink_text": bool(l.ink_text)},
                            "icon": l.icon}
    kits_out = []
    for kit in KITS:
        f = kit.filenames()
        cnt = kit_sheet_counts(kit)
        pg = kit_pages(kit)
        stems = preview_stems(kit)
        order = []
        for i, page in enumerate(pg["specs"]):
            order.append({"page": len(order) + 1, "kind": "specs", "source_sheet": i + 1, "source_pdf": f["specs"],
                          "items": [ALL_SPECS[k].letter for k in page],
                          "codes": [ALL_SPECS[k].code for k in page]})
        for i, page in enumerate(pg["labels"]):
            order.append({"page": len(order) + 1, "kind": "labels", "source_sheet": i + 1, "source_pdf": f["labels"],
                          "items": [ALL_LABELS[k].key for k in page],
                          "codes": [ALL_LABELS[k].code for k in page]})
        for i, page in enumerate(pg["numeric"]):
            order.append({"page": len(order) + 1, "kind": "numeric", "source_sheet": i + 1, "source_pdf": f["numeric"],
                          "items": [f"PSNUM:{d}" for d in page], "codes": list(DIGIT_CODES)})
        pv = {}
        for kind in ("specs", "labels", "numeric"):
            main = stems[kind]["main"]
            n = cnt[kind]
            pv[kind] = {
                "main": main,
                "width": preview_report[main]["width"],
                "height": preview_report[main]["height"],
                "page_count": n,
                "pages": [{"page": i + 1, "file": stems[kind]["pages"][i], "pdf_page": i + 1,
                           "width": preview_report[stems[kind]["pages"][i]]["width"],
                           "height": preview_report[stems[kind]["pages"][i]]["height"]} for i in range(n)],
                "legacy_main_alias": stems[kind]["legacy_main"],
                "legacy_page_aliases": stems[kind]["legacy_pages"][:n],
            }
        pdfs = {}
        for k in ("specs", "labels", "numeric", "all"):
            r = pdf_report[f[k]]
            pdfs[k] = {"file": f[k], "pages": r["pages"], "bytes": r["bytes"], "barcodes": r["expected_count"]}
        kits_out.append({
            "key": kit.key, "level": kit.level, "cn": kit.cn, "en": kit.en,
            "specs_count": len(kit.spec_keys), "labels_count": len(kit.label_keys), "digits_count": len(DIGITS),
            "total_codes": kit.total_codes,
            "specs_order": list(kit.spec_keys), "labels_order": list(kit.label_keys),
            "specs": [spec_cat[k] for k in kit.spec_keys],
            "labels": [label_cat[k] for k in kit.label_keys],
            "pages": {"specs": cnt["specs"], "labels": cnt["labels"], "numeric": cnt["numeric"], "all_in_one": cnt["all"]},
            "pdfs": pdfs,
            "all_in_one_page_order": order,
            "previews": pv,
        })
    return {
        "style": "Aurora Warehouse · PackFlow",
        "preview_rules": {
            "main_preview_kind": "vertical contact sheet of every page of that kind",
            "preview_width_px": PREVIEW_WIDTH,
            "page_image_px": [PREVIEW_WIDTH, PREVIEW_PAGE_H],
            "separator_between_pages_px": BAND_TOTAL_H,
            "separator_note": f"{BAND_TOP_GAP}px ink + {BAND_INNER_H}px caption band (amber rule, SHEET xx / yy, kit, kind) + {BAND_BOTTOM_GAP}px ink",
            "basic_main_names": "preview-basic-{specs,labels,numeric}.png (legacy aliases: preview-{specs,labels,numeric}.png, identical bytes)",
            "page_names": "preview-<kit>-<kind>-p<N>.png (basic also: preview-specs-p1.png, preview-labels-p1.png, preview-labels-p2.png, preview-numeric-p1.png)",
            "numeric": "single page — contact sheet equals the single 1320x1867 page image",
        },
        "grid": {
            "specs": {"columns": 2, "rows_per_sheet": 4, "per_sheet": 8, "card_mm": [92.5, 65.5], "row_gap_mm": 5.0, "barcode_mm": [84.5, 14.2]},
            "labels": {"columns": 2, "rows_per_sheet": 4, "per_sheet": 8, "card_mm": [92.5, 66.25], "row_gap_mm": 4.0, "barcode_mm": [84.5, 14.6]},
            "numeric": {"columns": 2, "rows_per_sheet": 5, "per_sheet": 10, "card_mm": [92.5, 52.2], "row_gap_mm": 4.2, "barcode_mm": [66.0, 16.0]},
            "partial_final_sheets": "centred block + ink 'kit complete' end panel (ADVANCED specs sheet 2 with 4 cards; BASIC labels sheet 2 with 2 cards)",
        },
        "catalog": {"specs": spec_cat, "labels": label_cat, "digit_codes": list(DIGIT_CODES)},
        "kits": kits_out,
        "totals": {
            "kits": len(KITS), "pdfs": len(pdf_report),
            "spec_cards": sum(len(k.spec_keys) for k in KITS),
            "labels": sum(len(k.label_keys) for k in KITS),
            "digit_cards": sum(len(DIGITS) for _ in KITS),
            "barcodes": sum(k.total_codes for k in KITS),
        },
    }


def main():
    t0 = time.time()
    register_fonts()
    built = build_pdfs()
    print("Generated PDFs:")
    for p in built:
        print(f"  {p.name:32s} {p.stat().st_size:>9,d} bytes")

    pdf_report, pdf_failures, pdf_ok = verify_pdfs()
    preview_report, preview_failures = make_previews()
    sim_report, sim_failures = camera_simulation()

    print("\nPDF verification (pypdf + PyMuPDF + zxing-cpp):")
    for name, e in pdf_report.items():
        print(f"  {name:32s} [{e['kit']:8s} {e['kind']:7s}] pages={e['pages']} A4={e['a4_portrait_ok']} "
              f"300dpi={len(e['decoded_300dpi'])}/{e['expected_count']} "
              f"200dpi={len(e['decoded_200dpi'])}/{e['expected_count']} match={e['exact_match']} "
              f"payload_hidden={e['anti_spoiler']['payload_hidden_ok']} raw_visible={e['anti_spoiler']['raw_visible_occurrences']} "
              f"visible_ok={e['visible_content']['all_present']}")
    print("\nPreview PNGs (contact sheets + full-size pages + aliases):")
    for name, s in preview_report.items():
        tag = s["role"]
        extra = ""
        if tag == "contact_sheet":
            extra = f" pages={s['pages']} sep={s['separator_px']}px"
        print(f"  {name:36s} {s['width']}x{s['height']:<5d} {s['bytes']:>8,d}B  {tag:26s} "
              f"decode={len(s['decode_at_preview_scale'])}/{s['expected_barcodes']} ok={s['preview_decode_all_ok']} "
              f"std={s['std_luma']}{extra}")
    print("\nCamera simulation (degraded 150-DPI raster, every page):")
    for name, s in sim_report.items():
        print(f"  {name:32s} pages={s['pages']} {s['decoded_count']}/{s['expected_count']} decoded  all_ok={s['all_decoded']} missing={s['missing']}")

    manifest = build_manifest(pdf_report, preview_report)
    main_names = {k["previews"][t]["main"] for k in manifest["kits"] for t in ("specs", "labels", "numeric")}
    files = []
    for p in sorted(OUT_DIR.iterdir()):
        if p.is_file() and p.suffix.lower() in (".pdf", ".png"):
            files.append({"name": p.name, "bytes": p.stat().st_size,
                          "kind": ("pdf" if p.suffix.lower() == ".pdf" else
                                   ("preview_main" if p.name in main_names else "preview"))})

    manifest["preview_pages_count"] = sum(len(k["previews"][t]["pages"]) for k in manifest["kits"] for t in ("specs", "labels", "numeric"))
    manifest["contact_sheets_count"] = 9
    manifest["legacy_alias_count"] = 3 + 4
    manifest["files"] = files

    inventory = {}
    for kit in KITS:
        f = kit.filenames()
        counts = kit_sheet_counts(kit)
        stems = preview_stems(kit)
        inventory[kit.key] = {
            "level": kit.level, "cn": kit.cn, "en": kit.en,
            "specs": len(kit.specs), "labels": len(kit.labels), "digits": len(DIGITS),
            "total_codes": kit.total_codes,
            "counts": counts,
            "spec_codes": [s.code for s in kit.specs],
            "label_codes": [l.code for l in kit.labels],
            "digit_codes": list(DIGIT_CODES),
            "files": f,
            "preview_main": {t: stems[t]["main"] for t in ("specs", "labels", "numeric")},
            "preview_pages": {t: stems[t]["pages"][:counts[t]] for t in ("specs", "labels", "numeric")},
        }
    n_main = 9
    n_pages = sum(len(k["previews"][t]["pages"]) for k in manifest["kits"] for t in ("specs", "labels", "numeric"))
    n_alias = len(preview_report) - n_main - n_pages
    totals = {
        "kits": len(KITS),
        "pdfs": len(pdf_report),
        "previews": len(preview_report),
        "preview_contact_sheets": n_main,
        "preview_pages": n_pages,
        "preview_aliases": n_alias,
        "specs": sum(len(k.specs) for k in KITS),
        "labels": sum(len(k.labels) for k in KITS),
        "digits": sum(len(DIGITS) for _ in KITS),
        "spec_cards": sum(len(k.specs) for k in KITS),
        "label_cards": sum(len(k.labels) for k in KITS),
        "digit_cards": sum(len(DIGITS) for _ in KITS),
        "total_codes": sum(k.total_codes for k in KITS),
    }
    all_failures = pdf_failures + preview_failures + sim_failures
    report = {
        "generated_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "generator": "scripts/pack-sort/generate_print_pdfs.py",
        "style": "Aurora Warehouse · PackFlow",
        "symbology": "Code 128-B (vector), ASCII raw values, 10-module quiet zones",
        "kits": [
            {"key": "basic", "level": "L1", "name": "基础物料包 / BASIC KIT", "specs": 8, "labels": 10, "digits": 10, "pages": {"specs": 1, "labels": 2, "numeric": 1, "all": 4}},
            {"key": "advanced", "level": "L2", "name": "进阶物料包 / ADVANCED KIT", "specs": 12, "labels": 16, "digits": 10, "pages": {"specs": 2, "labels": 2, "numeric": 1, "all": 5}},
            {"key": "master", "level": "L3", "name": "大师物料包 / MASTER KIT", "specs": 16, "labels": 24, "digits": 10, "pages": {"specs": 2, "labels": 3, "numeric": 1, "all": 6}},
        ],
        "inventory": {**inventory, "totals": totals},
        "anti_spoiler": {
            "rule": "no raw payload (PSSPEC:/PSLABEL:/PSNUM:) is rendered as readable text or stored in any PDF text layer",
            "all_pdfs_payload_hidden": all(e["anti_spoiler"]["payload_hidden_ok"] for e in pdf_report.values()),
            "raw_visible_occurrences_total": sum(e["anti_spoiler"]["raw_visible_occurrences"] for e in pdf_report.values()),
        },
        "expected_codes": {kit.key: expected_pages(kit.filenames()["all"]) for kit in KITS},
        "manifest": manifest,
        "pdfs": pdf_report,
        "previews": preview_report,
        "camera_simulation": sim_report,
        "failures": all_failures,
        "all_passed": bool(pdf_ok and not preview_failures and not sim_failures and not all_failures),
        "elapsed_seconds": round(time.time() - t0, 1),
    }
    REPORT_PATH.write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"\nReport: {REPORT_PATH}")
    print(f"Inventory: {totals['pdfs']} PDFs, {totals['previews']} PNGs "
          f"({totals['preview_contact_sheets']} contact sheets + {totals['preview_pages']} full-size pages + {totals['preview_aliases']} aliases), "
          f"{totals['spec_cards']} spec cards, {totals['label_cards']} labels, {totals['digit_cards']} digit cards, "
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
