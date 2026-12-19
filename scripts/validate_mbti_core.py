#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""校验「心象 EIDOLON · 人格星图」MBTI 核心题库。

用法：
    python scripts/validate_mbti_core.py
    python scripts/validate_mbti_core.py path/to/mbti-core-bank.json
    python scripts/validate_mbti_core.py --strict

退出码：0 = 校验通过；1 = 存在错误（--strict 时提示也视为失败）。
仅使用 Python 标准库；默认读取项目根目录下的 Data/mbti-core-bank.json。
"""

from __future__ import annotations

import argparse
import json
import re
import sys
from collections import Counter
from difflib import SequenceMatcher
from pathlib import Path

if hasattr(sys.stdout, "reconfigure"):
    try:
        sys.stdout.reconfigure(encoding="utf-8")
        sys.stderr.reconfigure(encoding="utf-8")
    except (AttributeError, ValueError):
        pass

ROOT = Path(__file__).resolve().parent.parent
DEFAULT_PATH = ROOT / "Data" / "mbti-core-bank.json"

AXES = ("EI", "SN", "TF", "JP")
FACETS = {
    "EI": ("社交能量", "表达方式", "独处恢复", "关系节奏"),
    "SN": ("信息偏好", "想象联想", "现实落地", "未来视野"),
    "TF": ("决策依据", "冲突处理", "共情表达", "原则边界"),
    "JP": ("计划组织", "确定性需求", "应变弹性", "秩序边界"),
}

TOTAL_MBTI = 80
PER_AXIS = 20
FACET_SIZE = 5
STANDARD_PER_AXIS = 10
STANDARD_PER_FACET_RANGE = (2, 3)
TOTAL_ATTENTION = 16
ATTENTION_STANDARD = 8
TOTAL_FOLLOWUPS = 8
FOLLOWUPS_PER_AXIS = 2
TOTAL_QUESTIONS = TOTAL_MBTI + TOTAL_ATTENTION + TOTAL_FOLLOWUPS

TOP_KEYS = ("version", "mbti", "attention", "followups")
MBTI_KEYS = ("id", "axis", "facet", "direction", "standard", "text")
ATTENTION_KEYS = ("id", "expected", "standard", "text")
FOLLOWUP_KEYS = ("id", "axis", "direction", "text")

CJK_RE = re.compile(r"[\u3400-\u4dbf\u4e00-\u9fff]")
CN_PUNCT = frozenset("，。；：？！、（）《》〈〉【】—…·～“”‘’")
ID_RE = re.compile(r"^(EI|SN|TF|JP)-(\d{2})$")
ATT_ID_RE = re.compile(r"^ATT-(\d{2})$")
FUP_ID_RE = re.compile(r"^FUP-(EI|SN|TF|JP)-(\d{2})$")

# 主题库与追问中不允许的极端/绝对化措辞（效度题按题意需要使用“从未”等，另行处理）。
EXTREME_WORDS = (
    "总是", "从不", "从未", "从来", "永远", "绝不", "决不", "绝对",
    "所有", "一律", "每次", "每次都", "一向", "向来", "必定", "肯定",
    "完全", "毫无", "毫不", "一定", "再也不", "无一例外", "始终",
)

# 容易让 1–5 都显得成立的模糊、骑墙措辞。
AMBIGUOUS_WORDS = (
    "有时", "有时候", "偶尔", "时而", "看情况", "视情况", "说不准", "说不定", "也许",
)

# 题干中不应出现的类型名、维度名、字母与“测试/得分”类字眼。
FORBIDDEN_TERMS = (
    "测试", "得分", "分数", "MBTI", "mbti",
    "人格类型", "性格类型", "性格", "人格", "类型",
    "内向", "外向", "直觉", "实感", "思考", "情感", "判断", "知觉",
    "理性", "感性",
)

DOUBLE_NEG_RE = re.compile(
    r"不是不|不能不|不得不|没有不|不无|未必不|并非不|不会不|不觉得不|不可能不"
)

# 边界追问应带有明确的取舍/对比，才能比主题库更“二选一”。
CONTRAST_MARKERS = (
    "比起", "而不是", "宁愿", "更愿意", "更想", "哪怕", "不急着",
    "更容易", "多半会", "放一放", "先搁", "抗拒",
)

# 近似重复警戒线：全部为题干的汉字归一化后用 SequenceMatcher 比较。
SIMILARITY_WARN = 0.65
SIMILARITY_ERROR = 0.86


def normalize_text(text: str) -> str:
    """只保留汉字，用于精确/近似重复比较。"""
    return "".join(CJK_RE.findall(text))


def is_pure_chinese(text: str) -> bool:
    """是否只由中文汉字与中文标点组成。"""
    return bool(text) and all(CJK_RE.fullmatch(ch) or ch in CN_PUNCT for ch in text)


class BankValidator:
    def __init__(self, data: object) -> None:
        self.data = data
        self.errors: list[str] = []
        self.warnings: list[str] = []
        self.mbti_records: list[dict] = []
        self.attention_records: list[dict] = []
        self.followup_records: list[dict] = []
        self.max_similarity = 0.0
        self.max_pair: tuple[str, str] | None = None

    # ------------------------------------------------------------------ 基础
    def err(self, scope: str, message: str) -> None:
        self.errors.append(f"[{scope}] {message}")

    def warn(self, scope: str, message: str) -> None:
        self.warnings.append(f"[{scope}] {message}")

    def _check_keys(self, item: dict, required: tuple[str, ...], scope: str) -> None:
        keys = set(item.keys())
        required_set = set(required)
        missing = [key for key in required if key not in keys]
        extra = sorted(keys - required_set)
        if missing:
            self.err(scope, "缺少字段：" + "、".join(missing))
        if extra:
            self.err(scope, "出现 schema 之外的字段：" + "、".join(extra))

    def check_item_text(
        self,
        scope: str,
        text: object,
        *,
        cjk_range: tuple[int, int],
        max_total: int = 56,
        check_extremes: bool = True,
        check_ambiguous: bool = True,
        check_terms: bool = True,
        check_double_negative: bool = True,
    ) -> int | None:
        """校验一条题干，返回汉字数；文本不是字符串时返回 None。"""
        if not isinstance(text, str):
            self.err(scope, "text 必须是字符串")
            return None
        if not text:
            self.err(scope, "text 不能为空")
            return 0
        if text != text.strip():
            self.err(scope, "text 首尾不得有多余空白")
        if "\n" in text or "\r" in text or "\t" in text:
            self.err(scope, "text 不得包含换行或制表符")

        bad_chars = [ch for ch in text if not (CJK_RE.fullmatch(ch) or ch in CN_PUNCT)]
        if bad_chars:
            shown = "、".join(f"{ch!r}(U+{ord(ch):04X})" for ch in bad_chars[:5])
            self.err(scope, f"text 须为全中文（仅简体汉字和中文标点），发现非法字符：{shown}")

        cjk_count = len(CJK_RE.findall(text))
        low, high = cjk_range
        if not (low <= cjk_count <= high):
            self.err(scope, f"text 汉字数为 {cjk_count}，应在 {low}–{high} 之间")
        if len(text) > max_total:
            self.err(scope, f"text 含标点共 {len(text)} 字，超过上限 {max_total}")

        if "我" not in text:
            self.err(scope, "text 须为第一人称，并包含“我”")
        if check_extremes:
            hits = [word for word in EXTREME_WORDS if word in text]
            if hits:
                self.err(scope, "text 含极端/绝对化措辞：" + "、".join(hits))
        if check_ambiguous:
            hits = [word for word in AMBIGUOUS_WORDS if word in text]
            if hits:
                self.err(scope, "text 含模糊两可措辞：" + "、".join(hits))
        if check_terms:
            hits = [word for word in FORBIDDEN_TERMS if word in text]
            if hits:
                self.err(scope, "text 含禁用词（类型名/维度名/测试或得分相关）：" + "、".join(hits))
        if check_double_negative:
            match = DOUBLE_NEG_RE.search(text)
            if match:
                self.err(scope, f"text 疑似双重否定：{match.group(0)}")
        return cjk_count

    # ------------------------------------------------------------------ 顶层
    def check_top_level(self) -> None:
        keys = set(self.data.keys())  # type: ignore[union-attr]
        missing = [key for key in TOP_KEYS if key not in keys]
        extra = sorted(keys - set(TOP_KEYS))
        if missing:
            self.err("顶层", "缺少字段：" + "、".join(missing))
        if extra:
            self.err("顶层", "出现 schema 之外的字段：" + "、".join(extra))
        version = self.data.get("version")  # type: ignore[union-attr]
        if version != "1.0":
            self.err("version", f'必须为 "1.0"，实际为 {version!r}')

    # ------------------------------------------------------------------ MBTI
    def check_mbti(self) -> None:
        raw = self.data.get("mbti")  # type: ignore[union-attr]
        if not isinstance(raw, list):
            self.err("mbti", "顶层 mbti 必须是数组")
            return
        if len(raw) != TOTAL_MBTI:
            self.err("mbti", f"主题库应有 {TOTAL_MBTI} 题（4 轴 × 20 题），实际 {len(raw)} 题")

        expected_ids = [
            f"{axis}-{number:02d}" for axis in AXES for number in range(1, PER_AXIS + 1)
        ]
        actual_ids: list[object] = []
        seen_ids: Counter[str] = Counter()

        for index, item in enumerate(raw):
            scope = f"mbti[{index + 1}]"
            if not isinstance(item, dict):
                self.err(scope, "题项必须是 JSON 对象")
                actual_ids.append(None)
                continue

            item_id = item.get("id")
            if isinstance(item_id, str):
                scope = item_id
                seen_ids[item_id] += 1
            actual_ids.append(item_id if isinstance(item_id, str) else None)

            self._check_keys(item, MBTI_KEYS, scope)

            match = ID_RE.fullmatch(item_id) if isinstance(item_id, str) else None
            if match is None:
                self.err(scope, 'id 必须符合“轴代码-两位数字”格式（如 "EI-01"）')

            axis = item.get("axis")
            if axis not in AXES:
                self.err(scope, f"axis 必须是 EI / SN / TF / JP 之一，实际为 {axis!r}")
            elif match is not None and axis != match.group(1):
                self.err(scope, f"axis（{axis}）与 id 前缀（{match.group(1)}）不一致")

            number = int(match.group(2)) if match is not None else None
            if number is not None and not (1 <= number <= PER_AXIS):
                self.err(scope, f"id 编号应在 01–{PER_AXIS:02d} 之间，实际为 {number:02d}")
                number = None

            facet = item.get("facet")
            if not isinstance(facet, str) or not facet:
                self.err(scope, "facet 必须是非空字符串")
            elif axis in AXES and facet not in FACETS[axis]:
                self.err(scope, f'facet "{facet}" 不属于轴 {axis} 的规定命名')
            if axis in AXES and number is not None:
                expected_facet = FACETS[axis][(number - 1) // FACET_SIZE]
                if isinstance(facet, str) and facet != expected_facet:
                    self.err(
                        scope,
                        f'按 01–20 的编号顺序，facet 应为 "{expected_facet}"，实际为 "{facet}"',
                    )

            direction = item.get("direction")
            if type(direction) is not int or direction not in (1, -1):
                self.err(scope, f"direction 只能是整数 +1 或 -1，实际为 {direction!r}")

            standard = item.get("standard")
            if type(standard) is not bool:
                self.err(scope, f"standard 必须是布尔值 true/false，实际为 {standard!r}")

            text = item.get("text")
            cjk_count = self.check_item_text(scope, text, cjk_range=(14, 42), max_total=56)

            if (
                axis in AXES
                and isinstance(facet, str)
                and facet in FACETS[axis]
                and type(direction) is int
                and direction in (1, -1)
                and type(standard) is bool
                and isinstance(item_id, str)
                and match is not None
                and isinstance(text, str)
            ):
                self.mbti_records.append(
                    {
                        "id": item_id,
                        "axis": axis,
                        "facet": facet,
                        "direction": direction,
                        "standard": standard,
                        "text": text,
                        "cjk_count": cjk_count,
                    }
                )

        # id 唯一性、完整性、排列顺序
        for item_id, count in sorted(seen_ids.items()):
            if count > 1:
                self.err("mbti", f"id 重复 {count} 次：{item_id}")
        present = set(actual_ids)
        missing = [item_id for item_id in expected_ids if item_id not in present]
        extra = sorted(str(x) for x in present if x not in expected_ids and x is not None)
        if missing:
            self.err("mbti", "缺少 id：" + "、".join(missing))
        if extra:
            self.err("mbti", "出现未定义 id：" + "、".join(extra))
        if actual_ids != expected_ids:
            if len(actual_ids) == len(expected_ids):
                for position, (got, want) in enumerate(zip(actual_ids, expected_ids), start=1):
                    if got != want:
                        self.err(
                            "mbti",
                            "id 须按 EI→SN→TF→JP 分组、每轴 01→20 连续排列；"
                            f"第 {position} 项为 {got!r}，应为 {want!r}",
                        )
                        break
            else:
                self.err(
                    "mbti",
                    "id 排列应为 EI-01…EI-20、SN-01…SN-20、TF-01…TF-20、JP-01…JP-20"
                    f"（共 {len(expected_ids)} 个）",
                )

        # 分轴 / 分 facet 统计校验
        for axis in AXES:
            records = [record for record in self.mbti_records if record["axis"] == axis]
            if len(records) != PER_AXIS:
                self.err(f"mbti/{axis}", f"应有 {PER_AXIS} 题，实际记录到 {len(records)} 题")
            plus = sum(1 for record in records if record["direction"] == 1)
            minus = sum(1 for record in records if record["direction"] == -1)
            if plus != 10 or minus != 10:
                self.err(
                    f"mbti/{axis}",
                    f"direction 应恰好 10 正向 / 10 反向，实际 +1 {plus} 题、-1 {minus} 题",
                )
            standard_records = [record for record in records if record["standard"]]
            if len(standard_records) != STANDARD_PER_AXIS:
                self.err(
                    f"mbti/{axis}",
                    f"standard=true 应恰好 {STANDARD_PER_AXIS} 题，实际 {len(standard_records)} 题",
                )
            std_plus = sum(1 for record in standard_records if record["direction"] == 1)
            std_minus = sum(1 for record in standard_records if record["direction"] == -1)
            if std_plus != 5 or std_minus != 5:
                self.err(
                    f"mbti/{axis}",
                    "标准题方向应为 5 正向 / 5 反向，"
                    f"实际 +1 {std_plus} 题、-1 {std_minus} 题",
                )
            for facet in FACETS[axis]:
                facet_records = [record for record in records if record["facet"] == facet]
                if len(facet_records) != FACET_SIZE:
                    self.err(
                        f"mbti/{axis}/{facet}",
                        f"应有 {FACET_SIZE} 题，实际 {len(facet_records)} 题",
                    )
                facet_plus = sum(1 for record in facet_records if record["direction"] == 1)
                facet_minus = sum(1 for record in facet_records if record["direction"] == -1)
                if facet_plus < 2 or facet_minus < 2:
                    self.err(
                        f"mbti/{axis}/{facet}",
                        "同一 facet 的正反向题应各至少 2 题，"
                        f"实际 +1 {facet_plus} 题、-1 {facet_minus} 题",
                    )
                facet_standard = [record for record in facet_records if record["standard"]]
                low, high = STANDARD_PER_FACET_RANGE
                if not (low <= len(facet_standard) <= high):
                    self.err(
                        f"mbti/{axis}/{facet}",
                        f"standard=true 应为 {low}–{high} 题，实际 {len(facet_standard)} 题",
                    )
                facet_std_plus = sum(
                    1 for record in facet_standard if record["direction"] == 1
                )
                facet_std_minus = sum(
                    1 for record in facet_standard if record["direction"] == -1
                )
                if facet_standard and (facet_std_plus < 1 or facet_std_minus < 1):
                    self.err(
                        f"mbti/{axis}/{facet}",
                        "同一 facet 的标准题应同时包含正向与反向，"
                        f"实际 +1 {facet_std_plus} 题、-1 {facet_std_minus} 题",
                    )

    # ------------------------------------------------------------------ 效度题
    def check_attention(self) -> None:
        raw = self.data.get("attention")  # type: ignore[union-attr]
        if not isinstance(raw, list):
            self.err("attention", "顶层 attention 必须是数组")
            return
        if len(raw) != TOTAL_ATTENTION:
            self.err("attention", f"应有 {TOTAL_ATTENTION} 题，实际 {len(raw)} 题")

        expected_ids = [f"ATT-{number:02d}" for number in range(1, TOTAL_ATTENTION + 1)]
        seen_ids: Counter[str] = Counter()
        actual_ids: list[object] = []

        for index, item in enumerate(raw):
            scope = f"attention[{index + 1}]"
            if not isinstance(item, dict):
                self.err(scope, "题项必须是 JSON 对象")
                actual_ids.append(None)
                continue

            item_id = item.get("id")
            if isinstance(item_id, str):
                scope = item_id
                seen_ids[item_id] += 1
            actual_ids.append(item_id if isinstance(item_id, str) else None)

            self._check_keys(item, ATTENTION_KEYS, scope)

            match = ATT_ID_RE.fullmatch(item_id) if isinstance(item_id, str) else None
            if match is None:
                self.err(scope, f'id 必须符合 "ATT-01" … "ATT-{TOTAL_ATTENTION:02d}" 的格式')
            elif int(match.group(1)) not in range(1, TOTAL_ATTENTION + 1):
                self.err(scope, f"id 编号应在 01–{TOTAL_ATTENTION:02d} 之间")

            expected = item.get("expected")
            if type(expected) is not int or expected not in (1, 2, 3, 4, 5):
                self.err(scope, f"expected 只能是 1–5 的整数，实际为 {expected!r}")

            standard = item.get("standard")
            if type(standard) is not bool:
                self.err(scope, f"standard 必须是布尔值 true/false，实际为 {standard!r}")

            text = item.get("text")
            cjk_count = self.check_item_text(
                scope,
                text,
                cjk_range=(8, 32),
                max_total=56,
                check_extremes=False,
                check_ambiguous=False,
                check_double_negative=False,
            )

            if (
                match is not None
                and isinstance(item_id, str)
                and type(expected) is int
                and expected in (1, 2, 3, 4, 5)
                and type(standard) is bool
                and isinstance(text, str)
            ):
                self.attention_records.append(
                    {
                        "id": item_id,
                        "expected": expected,
                        "standard": standard,
                        "text": text,
                        "cjk_count": cjk_count,
                    }
                )

        for item_id, count in sorted(seen_ids.items()):
            if count > 1:
                self.err("attention", f"id 重复 {count} 次：{item_id}")
        present = set(actual_ids)
        missing = [item_id for item_id in expected_ids if item_id not in present]
        extra = sorted(str(x) for x in present if x not in expected_ids and x is not None)
        if missing:
            self.err("attention", "缺少 id：" + "、".join(missing))
        if extra:
            self.err("attention", "出现未定义 id：" + "、".join(extra))

        standard_records = [record for record in self.attention_records if record["standard"]]
        if len(standard_records) != ATTENTION_STANDARD:
            self.err(
                "attention",
                f"standard=true 应恰好 {ATTENTION_STANDARD} 题，实际 {len(standard_records)} 题",
            )
        expected_standard_ids = [f"ATT-{number:02d}" for number in range(1, ATTENTION_STANDARD + 1)]
        if sorted(record["id"] for record in standard_records) != expected_standard_ids:
            self.warn(
                "attention",
                f"建议将 ATT-01 … ATT-{ATTENTION_STANDARD:02d} 设为 standard=true；实际为："
                + "、".join(sorted(record["id"] for record in standard_records)),
            )

        expected_counts = Counter(record["expected"] for record in self.attention_records)
        missing_expected = [value for value in (1, 2, 3, 4, 5) if expected_counts[value] == 0]
        if missing_expected:
            self.warn(
                "attention",
                "建议 expected 覆盖 1–5 全部五档（含明确指令题）；缺少："
                + "、".join(str(value) for value in missing_expected),
            )
        standard_expected = Counter(record["expected"] for record in standard_records)
        if standard_expected[2] == 0 or standard_expected[3] == 0:
            self.warn(
                "attention",
                "建议 standard 池至少包含 1 道 expected=2 与 1 道 expected=3 的明确指令题",
            )

    # ------------------------------------------------------------------ 边界追问
    def check_followups(self) -> None:
        raw = self.data.get("followups")  # type: ignore[union-attr]
        if not isinstance(raw, list):
            self.err("followups", "顶层 followups 必须是数组")
            return
        if len(raw) != TOTAL_FOLLOWUPS:
            self.err("followups", f"应有 {TOTAL_FOLLOWUPS} 题，实际 {len(raw)} 题")

        expected_ids = [
            f"FUP-{axis}-{number:02d}" for axis in AXES for number in (1, 2)
        ]
        seen_ids: Counter[str] = Counter()
        actual_ids: list[object] = []

        for index, item in enumerate(raw):
            scope = f"followups[{index + 1}]"
            if not isinstance(item, dict):
                self.err(scope, "题项必须是 JSON 对象")
                actual_ids.append(None)
                continue

            item_id = item.get("id")
            if isinstance(item_id, str):
                scope = item_id
                seen_ids[item_id] += 1
            actual_ids.append(item_id if isinstance(item_id, str) else None)

            self._check_keys(item, FOLLOWUP_KEYS, scope)

            match = FUP_ID_RE.fullmatch(item_id) if isinstance(item_id, str) else None
            if match is None:
                self.err(scope, 'id 必须符合 "FUP-轴代码-两位数字" 格式（如 "FUP-EI-01"）')

            axis = item.get("axis")
            if axis not in AXES:
                self.err(scope, f"axis 必须是 EI / SN / TF / JP 之一，实际为 {axis!r}")
            elif match is not None and axis != match.group(1):
                self.err(scope, f"axis（{axis}）与 id 前缀（{match.group(1)}）不一致")

            number = int(match.group(2)) if match is not None else None
            if number is not None and number not in (1, 2):
                self.err(scope, "追问编号只能是 01 或 02（每轴各一正一反）")
                number = None

            direction = item.get("direction")
            if type(direction) is not int or direction not in (1, -1):
                self.err(scope, f"direction 只能是整数 +1 或 -1，实际为 {direction!r}")
            elif number == 1 and direction != 1:
                self.err(scope, "按约定 FUP-XX-01 为正向题，direction 应为 +1")
            elif number == 2 and direction != -1:
                self.err(scope, "按约定 FUP-XX-02 为反向题，direction 应为 -1")

            text = item.get("text")
            cjk_count = self.check_item_text(scope, text, cjk_range=(14, 42), max_total=56)
            if isinstance(text, str) and not any(marker in text for marker in CONTRAST_MARKERS):
                self.err(
                    scope,
                    "边界追问应比主题库更“二选一”，需包含明确的对比或取舍表达"
                    "（如“比起……更想……”“哪怕”“不急着”等）",
                )

            if (
                match is not None
                and isinstance(item_id, str)
                and axis in AXES
                and type(direction) is int
                and direction in (1, -1)
                and isinstance(text, str)
            ):
                self.followup_records.append(
                    {
                        "id": item_id,
                        "axis": axis,
                        "direction": direction,
                        "text": text,
                        "cjk_count": cjk_count,
                    }
                )

        for item_id, count in sorted(seen_ids.items()):
            if count > 1:
                self.err("followups", f"id 重复 {count} 次：{item_id}")
        present = set(actual_ids)
        missing = [item_id for item_id in expected_ids if item_id not in present]
        extra = sorted(str(x) for x in present if x not in expected_ids and x is not None)
        if missing:
            self.err("followups", "缺少 id：" + "、".join(missing))
        if extra:
            self.err("followups", "出现未定义 id：" + "、".join(extra))

        for axis in AXES:
            records = [record for record in self.followup_records if record["axis"] == axis]
            if len(records) != FOLLOWUPS_PER_AXIS:
                self.err(
                    f"followups/{axis}",
                    f"应有 {FOLLOWUPS_PER_AXIS} 题，实际记录到 {len(records)} 题",
                )
            directions = Counter(record["direction"] for record in records)
            if directions[1] != 1 or directions[-1] != 1:
                self.err(
                    f"followups/{axis}",
                    "每轴追问应一正一反，"
                    f"实际 +1 {directions[1]} 题、-1 {directions[-1]} 题",
                )

    # ------------------------------------------------------------------ 全局
    def check_global(self) -> None:
        text_items: list[tuple[str, str, str]] = []
        text_items += [("mbti", r["id"], r["text"]) for r in self.mbti_records]
        text_items += [("attention", r["id"], r["text"]) for r in self.attention_records]
        text_items += [("followups", r["id"], r["text"]) for r in self.followup_records]

        all_ids = [item_id for _, item_id, _ in text_items]
        for item_id, count in sorted(Counter(all_ids).items()):
            if count > 1:
                self.err("全局", f"id 在多个分区中重复：{item_id}（{count} 次）")

        if len(text_items) != TOTAL_QUESTIONS:
            self.err(
                "全局",
                f"可校验题干应为 {TOTAL_QUESTIONS} 条，实际 {len(text_items)} 条（存在字段错误）",
            )

        # 精确重复：忽略标点后逐字比较。
        by_norm: dict[str, tuple[str, str]] = {}
        for section, item_id, text in text_items:
            normalized = normalize_text(text)
            if not normalized:
                continue
            if normalized in by_norm:
                prev_section, prev_id = by_norm[normalized]
                self.err("文本", f"题干完全重复：{prev_id} 与 {item_id}（{prev_section} / {section}）")
            else:
                by_norm[normalized] = (section, item_id)

        # 近似重复：对全部 92 条题干做两两比较，避免追问照搬主问题或同义改写。
        normed = [(section, item_id, normalize_text(text)) for section, item_id, text in text_items]
        near_pairs: list[tuple[float, str, str]] = []
        for left in range(len(normed)):
            for right in range(left + 1, len(normed)):
                ratio = SequenceMatcher(
                    None, normed[left][2], normed[right][2]
                ).ratio()
                if ratio > self.max_similarity:
                    self.max_similarity = ratio
                    self.max_pair = (normed[left][1], normed[right][1])
                if ratio >= SIMILARITY_ERROR:
                    self.err(
                        "文本",
                        f"题干近似度过高（{ratio:.3f}）：{normed[left][1]} ↔ {normed[right][1]}",
                    )
                elif ratio >= SIMILARITY_WARN:
                    near_pairs.append((ratio, normed[left][1], normed[right][1]))
        for ratio, left_id, right_id in sorted(near_pairs, reverse=True):
            self.warn(
                "文本",
                f"题干近似度偏高（{ratio:.3f}）：{left_id} ↔ {right_id}，请确认不是同义重复",
            )

    # ------------------------------------------------------------------ 执行
    def run_checks(self) -> None:
        if not isinstance(self.data, dict):
            self.err("顶层", "JSON 根节点必须是对象")
            return
        self.check_top_level()
        self.check_mbti()
        self.check_attention()
        self.check_followups()
        self.check_global()

    # ------------------------------------------------------------------ 报告
    def print_report(self) -> None:
        print()
        print(f"[1] MBTI 主题库：{len(self.mbti_records)} 题（4 轴 × 20 题；16 个 facet × 5 题）")
        print("轴   题量  direction(+1/-1)  standard(true/false)  标准题方向(+1/-1)  facet 标准题数")
        for axis in AXES:
            records = [r for r in self.mbti_records if r["axis"] == axis]
            plus = sum(1 for r in records if r["direction"] == 1)
            minus = sum(1 for r in records if r["direction"] == -1)
            standard = [r for r in records if r["standard"]]
            std_plus = sum(1 for r in standard if r["direction"] == 1)
            std_minus = sum(1 for r in standard if r["direction"] == -1)
            facet_std = [
                sum(1 for r in records if r["facet"] == facet and r["standard"])
                for facet in FACETS[axis]
            ]
            print(
                f"{axis:<4} {len(records):>3}   {plus:>2} / {minus:<2}          "
                f"{len(standard):>2} / {len(records) - len(standard):<2}             "
                f"{std_plus:>2} / {std_minus:<2}             "
                + " / ".join(str(value) for value in facet_std)
            )

        print("  facet 明细：")
        for axis in AXES:
            for facet in FACETS[axis]:
                records = [
                    r for r in self.mbti_records if r["axis"] == axis and r["facet"] == facet
                ]
                plus = sum(1 for r in records if r["direction"] == 1)
                minus = sum(1 for r in records if r["direction"] == -1)
                standard = [r for r in records if r["standard"]]
                std_plus = sum(1 for r in standard if r["direction"] == 1)
                std_minus = sum(1 for r in standard if r["direction"] == -1)
                print(
                    f"  {axis} · {facet}：{len(records)} 题 | "
                    f"方向 +1/-1 = {plus}/{minus} | "
                    f"standard {len(standard)} 题（+1/-1 = {std_plus}/{std_minus}）"
                )

        cjk_counts = [
            r["cjk_count"] for r in self.mbti_records if isinstance(r["cjk_count"], int)
        ]
        total_lengths = [len(r["text"]) for r in self.mbti_records]
        if cjk_counts:
            print(
                f"  文本长度：汉字 {min(cjk_counts)}–{max(cjk_counts)}"
                f"（建议 14–42）；含标点最长 {max(total_lengths)} 字（上限 56）"
            )

        print()
        print(f"[2] 效度题 attention：{len(self.attention_records)} 题（其中 standard=true {ATTENTION_STANDARD} 题）")
        print("  id       expected  standard  题干")
        for record in sorted(self.attention_records, key=lambda r: r["id"]):
            standard_text = "true" if record["standard"] else "false"
            print(
                f"  {record['id']:<8} {record['expected']:<9} "
                f"{standard_text:<9} {record['text']}"
            )
        std_ids = sorted(r["id"] for r in self.attention_records if r["standard"])
        expected_counts = Counter(r["expected"] for r in self.attention_records)
        expected_summary = "、".join(
            f"{value} × {expected_counts[value]}" for value in (1, 2, 3, 4, 5)
        )
        print(
            f"  标准效度题：{'、'.join(std_ids) if std_ids else '—'}（{len(std_ids)} 题）；"
            f"expected 分布：{expected_summary}"
        )

        print()
        print(f"[3] 边界追问 followups：{len(self.followup_records)} 题（每轴 2 题，一正一反）")
        print("  id            axis  direction  题干")
        axis_order = {axis: index for index, axis in enumerate(AXES)}
        for record in sorted(
            self.followup_records, key=lambda r: (axis_order.get(r["axis"], 99), r["id"])
        ):
            sign = "+1" if record["direction"] == 1 else "-1"
            print(
                f"  {record['id']:<13} {record['axis']:<4}  {sign:<9}  {record['text']}"
            )
        per_axis = []
        for axis in AXES:
            records = [r for r in self.followup_records if r["axis"] == axis]
            plus = sum(1 for r in records if r["direction"] == 1)
            minus = sum(1 for r in records if r["direction"] == -1)
            per_axis.append(f"{axis} +1×{plus}、-1×{minus}")
        print("  每轴方向：" + "；".join(per_axis))

        print()
        print("[4] 文本质量与唯一性")
        text_items: list[tuple[str, str, str]] = []
        text_items += [("mbti", r["id"], r["text"]) for r in self.mbti_records]
        text_items += [("attention", r["id"], r["text"]) for r in self.attention_records]
        text_items += [("followups", r["id"], r["text"]) for r in self.followup_records]
        total = len(text_items)
        pure_chinese = sum(1 for _, _, text in text_items if is_pure_chinese(text))
        first_person = sum(1 for _, _, text in text_items if "我" in text)
        forbidden_hits = sum(
            sum(1 for word in FORBIDDEN_TERMS if word in text) for _, _, text in text_items
        )
        extreme_hits = sum(
            sum(1 for word in EXTREME_WORDS if word in text)
            for section, _, text in text_items
            if section != "attention"
        )
        ambiguous_hits = sum(
            sum(1 for word in AMBIGUOUS_WORDS if word in text)
            for section, _, text in text_items
            if section != "attention"
        )
        double_neg_hits = sum(
            1
            for section, _, text in text_items
            if section != "attention" and DOUBLE_NEG_RE.search(text)
        )
        norms = [normalize_text(text) for _, _, text in text_items]
        duplicate_groups = total - len(set(norms))

        print(f"  全中文（仅简体汉字 + 中文标点）：{pure_chinese} / {total}")
        print(f"  第一人称“我”：{first_person} / {total}")
        print(f"  禁用词（类型名/维度名/测试或得分相关）：{forbidden_hits} 处")
        print(
            f"  极端词 / 两可词 / 双重否定（主题库 + 追问）：{extreme_hits + ambiguous_hits + double_neg_hits} 处"
            f"（极端 {extreme_hits}、两可 {ambiguous_hits}、双重否定 {double_neg_hits}）"
        )
        print(f"  精确重复：{duplicate_groups} 组")
        if self.max_pair is not None:
            status = (
                f"低于 {SIMILARITY_WARN:.3f} 警戒线"
                if self.max_similarity < SIMILARITY_WARN
                else f"达到或超过 {SIMILARITY_WARN:.3f} 警戒线，请复核"
            )
            print(
                f"  近似重复：最高相似度 {self.max_similarity:.3f}"
                f"（{self.max_pair[0]} ↔ {self.max_pair[1]}），{status}"
            )
        else:
            print("  近似重复：无可比对文本")

        print()
        print("[5] 问题清单")
        if not self.errors and not self.warnings:
            print("  无错误、无提示。")
        if self.errors:
            print(f"  错误（{len(self.errors)}）：")
            for message in self.errors:
                print(f"    - {message}")
        if self.warnings:
            print(f"  提示（{len(self.warnings)}）：")
            for message in self.warnings:
                print(f"    - {message}")

        print()
        if self.errors:
            print(
                f"结论：校验未通过（{len(self.errors)} 项错误，{len(self.warnings)} 条提示）。"
            )
        elif self.warnings:
            print(f"结论：校验通过，但有 {len(self.warnings)} 条提示建议复核。")
        else:
            print(f"结论：校验通过，{total} 道题全部符合要求（0 错误，0 提示）。")


def _reject_duplicate_keys(pairs: list[tuple[str, object]]) -> dict:
    obj: dict = {}
    for key, value in pairs:
        if key in obj:
            raise ValueError(f"对象中出现重复键 {key!r}")
        obj[key] = value
    return obj


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        description="校验「心象 EIDOLON · 人格星图」MBTI 核心题库 JSON。"
    )
    parser.add_argument(
        "path",
        nargs="?",
        default=str(DEFAULT_PATH),
        help="题库 JSON 路径（默认 Data/mbti-core-bank.json）",
    )
    parser.add_argument(
        "--strict",
        action="store_true",
        help="把提示也视为失败（存在提示时退出码为 1）",
    )
    args = parser.parse_args(argv)
    path = Path(args.path)
    if not path.is_absolute():
        path = (Path.cwd() / path).resolve()

    print("=" * 72)
    print("心象 EIDOLON · 人格星图 —— MBTI 核心题库校验报告")
    print("=" * 72)
    print(f"题库文件：{path}")

    if not path.is_file():
        print("文件大小：—")
        print("[文件] 找不到题库文件。")
        print("结论：校验失败。")
        return 1

    size_bytes = path.stat().st_size
    print(f"文件大小：{size_bytes:,} 字节")
    raw = path.read_bytes()
    had_bom = raw.startswith(b"\xef\xbb\xbf")

    try:
        text = raw.decode("utf-8-sig" if had_bom else "utf-8")
    except UnicodeDecodeError as exc:
        print(f"[文件] 不是合法的 UTF-8 文本：{exc}")
        print("结论：校验失败。")
        return 1

    try:
        data = json.loads(text, object_pairs_hook=_reject_duplicate_keys)
    except json.JSONDecodeError as exc:
        print(f"[JSON] 解析失败：{exc.msg}（第 {exc.lineno} 行第 {exc.colno} 列）")
        print("结论：校验失败。")
        return 1
    except ValueError as exc:
        print(f"[JSON] 解析失败：{exc}")
        print("结论：校验失败。")
        return 1

    print("JSON 解析：通过（UTF-8 无重复键）")

    validator = BankValidator(data)
    if had_bom:
        validator.err("文件", "检测到 UTF-8 BOM；请保存为无 BOM 的 UTF-8。")
    validator.run_checks()
    validator.print_report()

    if validator.errors:
        return 1
    if args.strict and validator.warnings:
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
