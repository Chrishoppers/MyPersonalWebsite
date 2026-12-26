#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""「心象 EIDOLON · 人格星图」AI 多体系交叉题库校验脚本。

用法：
    python scripts/validate_mbti_cross.py
    python scripts/validate_mbti_cross.py path/to/mbti-cross-bank.json

约定：
- 所有题目共用 5 点同意度量表：1 非常不同意 / 2 比较不同意 / 3 中立 /
  4 比较同意 / 5 非常同意。量表由产品侧固定，严格 schema 不包含该字段，
  因此这里只保留常量说明，不要求 JSON 中出现 scale。
- 题库 JSON 顶层只允许 version、items；每题只允许
  id / system / target / direction / facet / text 六个字段。
  DISC、RIASEC、ATTACH 由服务端按 target + direction 自动计分，
  出现 weights 或任何多余字段都视为错误。
- 依赖：仅 Python 标准库。校验失败时进程退出码为 1。
"""

from __future__ import annotations

import codecs
import json
import re
import sys
from collections import Counter, defaultdict
from pathlib import Path

# ---------------------------------------------------------------------------
# 常量：量表、schema、预期题量
# ---------------------------------------------------------------------------

SCALE_LABELS = ("非常不同意", "比较不同意", "中立", "比较同意", "非常同意")

VERSION = "1.0"
TOP_LEVEL_KEYS = ("version", "items")
ITEM_KEYS = ("id", "system", "target", "direction", "facet", "text")

SYSTEM_TARGETS = {
    "BIG_N": ("BIG_N",),
    "DISC": ("DISC_D", "DISC_I", "DISC_S", "DISC_C"),
    "RIASEC": ("RIASEC_R", "RIASEC_I", "RIASEC_A", "RIASEC_S", "RIASEC_E", "RIASEC_C"),
    "ATTACH": ("ATTACH_ANX", "ATTACH_AVOID"),
}
TARGET_SYSTEM = {t: s for s, ts in SYSTEM_TARGETS.items() for t in ts}

# 预期题目清单（顺序即建议的呈现/存放顺序）。同时决定 target 与系统题量。
EXPECTED_ID_TARGET = {
    "BIGN-01": "BIG_N",
    "BIGN-02": "BIG_N",
    "BIGN-03": "BIG_N",
    "BIGN-04": "BIG_N",
    "BIGN-05": "BIG_N",
    "BIGN-06": "BIG_N",
    "BIGN-07": "BIG_N",
    "BIGN-08": "BIG_N",
    "BIGN-09": "BIG_N",
    "BIGN-10": "BIG_N",
    "BIGN-11": "BIG_N",
    "BIGN-12": "BIG_N",
    "DISC-D-01": "DISC_D",
    "DISC-D-02": "DISC_D",
    "DISC-D-03": "DISC_D",
    "DISC-D-04": "DISC_D",
    "DISC-I-01": "DISC_I",
    "DISC-I-02": "DISC_I",
    "DISC-I-03": "DISC_I",
    "DISC-I-04": "DISC_I",
    "DISC-S-01": "DISC_S",
    "DISC-S-02": "DISC_S",
    "DISC-S-03": "DISC_S",
    "DISC-S-04": "DISC_S",
    "DISC-C-01": "DISC_C",
    "DISC-C-02": "DISC_C",
    "DISC-C-03": "DISC_C",
    "DISC-C-04": "DISC_C",
    "RIASEC-R-01": "RIASEC_R",
    "RIASEC-R-02": "RIASEC_R",
    "RIASEC-I-01": "RIASEC_I",
    "RIASEC-I-02": "RIASEC_I",
    "RIASEC-A-01": "RIASEC_A",
    "RIASEC-A-02": "RIASEC_A",
    "RIASEC-S-01": "RIASEC_S",
    "RIASEC-S-02": "RIASEC_S",
    "RIASEC-E-01": "RIASEC_E",
    "RIASEC-E-02": "RIASEC_E",
    "RIASEC-C-01": "RIASEC_C",
    "RIASEC-C-02": "RIASEC_C",
    "ATTACH-ANX-01": "ATTACH_ANX",
    "ATTACH-ANX-02": "ATTACH_ANX",
    "ATTACH-ANX-03": "ATTACH_ANX",
    "ATTACH-ANX-04": "ATTACH_ANX",
    "ATTACH-ANX-05": "ATTACH_ANX",
    "ATTACH-AVOID-01": "ATTACH_AVOID",
    "ATTACH-AVOID-02": "ATTACH_AVOID",
    "ATTACH-AVOID-03": "ATTACH_AVOID",
    "ATTACH-AVOID-04": "ATTACH_AVOID",
    "ATTACH-AVOID-05": "ATTACH_AVOID",
}
EXPECTED_IDS = list(EXPECTED_ID_TARGET)
EXPECTED_TARGET_COUNTS = dict(Counter(EXPECTED_ID_TARGET.values()))
EXPECTED_SYSTEM_COUNTS = dict(
    Counter(TARGET_SYSTEM[t] for t in EXPECTED_ID_TARGET.values())
)

# 每个 target 的 direction 分布：+1 = 同意指向构念高分，-1 = 反向计分。
EXPECTED_DIRECTION_COUNTS = {
    "BIG_N": {1: 6, -1: 6},          # 6 正 6 反，每个 facet 2 题
    "DISC_D": {1: 4},
    "DISC_I": {1: 4},
    "DISC_S": {1: 4},
    "DISC_C": {1: 4},
    "RIASEC_R": {1: 2},
    "RIASEC_I": {1: 2},
    "RIASEC_A": {1: 2},
    "RIASEC_S": {1: 2},
    "RIASEC_E": {1: 2},
    "RIASEC_C": {1: 2},
    "ATTACH_ANX": {1: 3, -1: 2},     # 3 正 2 反
    "ATTACH_AVOID": {1: 2, -1: 3},   # 2 正 3 反
}

# facet 约定
DISC_FACET = {"DISC_D": "掌控", "DISC_I": "影响", "DISC_S": "稳健", "DISC_C": "严谨"}
RIASEC_FACET = {
    "RIASEC_R": "现实型",
    "RIASEC_I": "研究型",
    "RIASEC_A": "艺术型",
    "RIASEC_S": "社会型",
    "RIASEC_E": "企业型",
    "RIASEC_C": "常规型",
}
ATTACH_FACET = {"ATTACH_ANX": "依恋焦虑", "ATTACH_AVOID": "依恋回避"}
BIGN_POSITIVE_FACETS = ("情绪波动", "压力敏感", "忧虑反刍")
BIGN_STABILITY_FACETS = ("情绪稳定", "压力复原", "松弛感")

# 题干文本约束
MIN_HAN = 16   # 约 16–44 个汉字
MAX_HAN = 44
MIN_TOTAL = 16  # 含标点总字数上限 56
MAX_TOTAL = 56

HAN_RE = re.compile(r"[\u3400-\u4dbf\u4e00-\u9fff]")
LATIN_RE = re.compile(r"[A-Za-zＡ-Ｚａ-ｚ]")
# 同一分句（不跨逗号/句号）里出现两次否定词，提示可能的双重否定。
DOUBLE_NEG_RE = re.compile(r"(?:不|没|无)[^，。；、！？\s]{0,5}(?:不|没|无)")
# 明显的并列/递进连接词：提示可能把两个问题合并成一题，交人工确认。
MULTI_BARREL_RE = re.compile(r"而且|并且|同时|既[^，。]{0,12}又|一方面|另一方面")

# 题干不应出现的系统名、类型术语、测评元词（用户看不到任何维度/系统标签）。
FORBIDDEN_META_TERMS = (
    "MBTI", "DISC", "RIASEC", "霍兰德", "大五", "神经质", "依恋",
    "焦虑型", "回避型", "掌控型", "影响型", "稳健型", "严谨型",
    "现实型", "研究型", "艺术型", "社会型", "企业型", "常规型",
    "测试", "测评", "量表", "维度", "得分", "分数", "诊断",
    "题目", "选项", "问卷", "系统", "类型", "字母",
)
# 绝对化/病理化/偏激措辞：题干应正常化情绪体验，避免极端句。
EXTREME_TERMS = (
    "总是", "从不", "永远", "完全", "绝对", "彻底", "每次", "所有",
    "崩溃", "疯了", "绝望", "自杀", "自残", "暴力", "殴打", "辱骂",
    "威胁", "惩罚", "受不了", "无法忍受", "极度", "毫无",
)

CHECKS = (
    ("JSON", "JSON 合法（UTF-8、无 BOM、无重复键）"),
    ("SCHEMA", "顶层与题目字段严格符合 schema（version=1.0；无多余字段）"),
    ("WEIGHTS", "无 weights 字段（服务端按 target + direction 自动计分）"),
    ("ID", "id 唯一、在约定清单内、且与 target 一一对应"),
    ("TARGET", "system 与 target 取值合法且互相匹配"),
    ("COUNT", "总题量与各系统 / 各 target 题量符合约定"),
    ("DIRECTION", "direction 合法且正反向分布符合约定（BIG_N 6+/6-；ATTACH 焦虑 3+/2-、回避 2+/3-；DISC/RIASEC 全 +）"),
    ("FACET", "facet 合法且与 target / direction 对应（BIG_N 六种各 2 题）"),
    ("TEXT", "题干唯一、16–44 汉字且不超过 56 字、第一人称、无系统名/类型字母/极端词/双重否定"),
)

DEFAULT_BANK = Path(__file__).resolve().parent.parent / "Data" / "mbti-cross-bank.json"


# ---------------------------------------------------------------------------
# 读取 JSON
# ---------------------------------------------------------------------------


def _reject_duplicate_keys(pairs):
    """object_pairs_hook：JSON 对象内出现重复键时报错（json 默认会静默覆盖）。"""
    obj = {}
    for key, value in pairs:
        if key in obj:
            raise ValueError(f"JSON 对象中出现重复键：{key!r}")
        obj[key] = value
    return obj


def load_bank(path: Path):
    """返回 (data, errors)。data 为 None 表示无法解析，后续校验不再执行。"""
    errors = []  # list[(code, message)]
    raw = path.read_bytes()

    if raw.startswith(codecs.BOM_UTF8):
        errors.append(("JSON", "文件带 UTF-8 BOM；请保存为无 BOM 的 UTF-8"))
        raw = raw[len(codecs.BOM_UTF8):]

    try:
        text = raw.decode("utf-8")
    except UnicodeDecodeError as exc:
        errors.append(("JSON", f"文件不是合法 UTF-8：{exc}"))
        return None, errors

    try:
        data = json.loads(text, object_pairs_hook=_reject_duplicate_keys)
    except (json.JSONDecodeError, ValueError) as exc:
        errors.append(("JSON", f"JSON 解析失败：{exc}"))
        return None, errors

    return data, errors


# ---------------------------------------------------------------------------
# 工具
# ---------------------------------------------------------------------------


def _scan_key(obj, key, path="$"):
    """递归找出所有名为 key 的键路径（用于扫描任意层级的 weights）。"""
    found = []
    if isinstance(obj, dict):
        for k, v in obj.items():
            child = f"{path}.{k}"
            if k == key:
                found.append(child)
            found.extend(_scan_key(v, key, child))
    elif isinstance(obj, list):
        for i, v in enumerate(obj):
            found.extend(_scan_key(v, key, f"{path}[{i}]"))
    return found


def allowed_facets(target, direction):
    """返回某 target 在给定 direction 下允许的 facet 集合（宽松：未知方向返回全部）。"""
    if target == "BIG_N":
        if direction == 1:
            return set(BIGN_POSITIVE_FACETS)
        if direction == -1:
            return set(BIGN_STABILITY_FACETS)
        return set(BIGN_POSITIVE_FACETS) | set(BIGN_STABILITY_FACETS)
    if target in DISC_FACET:
        return {DISC_FACET[target]}
    if target in RIASEC_FACET:
        return {RIASEC_FACET[target]}
    if target in ATTACH_FACET:
        return {ATTACH_FACET[target]}
    return set()


def canonical_facets(target):
    """某 target 的规范 facet 顺序，用于概览展示。"""
    if target == "BIG_N":
        return list(BIGN_POSITIVE_FACETS + BIGN_STABILITY_FACETS)
    if target in DISC_FACET:
        return [DISC_FACET[target]]
    if target in RIASEC_FACET:
        return [RIASEC_FACET[target]]
    if target in ATTACH_FACET:
        return [ATTACH_FACET[target]]
    return []


def _empty_summary():
    return {
        "total": 0,
        "system_counts": {},
        "target_counts": {},
        "direction_counts_by_target": {},
        "total_positive": 0,
        "total_negative": 0,
        "facets_by_target": {},
        "text_count": 0,
        "unique_texts": 0,
        "han_min": None,
        "han_max": None,
        "total_min": None,
        "total_max": None,
        "weights_found": False,
    }


# ---------------------------------------------------------------------------
# 核心校验
# ---------------------------------------------------------------------------


def validate_bank(data):
    """校验已解析的题库数据。

    返回 (errors, warnings, summary)：
      errors / warnings 为 list[(code, message)]；summary 为概览统计。
    """
    errors = []    # (code, message)
    warnings = []  # (code, message)

    def add(code, msg):
        errors.append((code, msg))

    def warn(code, msg):
        warnings.append((code, msg))

    if not isinstance(data, dict):
        add("SCHEMA", "JSON 顶层必须是对象")
        return errors, warnings, _empty_summary()

    weights_found = bool(_scan_key(data, "weights"))

    # ---- 顶层字段 ----
    for key in TOP_LEVEL_KEYS:
        if key not in data:
            add("SCHEMA", f"顶层缺少字段 {key!r}")
    for key in data:
        if key not in TOP_LEVEL_KEYS:
            if key == "weights":
                add("WEIGHTS", "顶层出现多余的 weights 字段")
            else:
                add(
                    "SCHEMA",
                    f"顶层出现多余字段 {key!r}（只允许：{'、'.join(TOP_LEVEL_KEYS)}）",
                )
    if "version" in data and data["version"] != VERSION:
        add("SCHEMA", f"version 应为 {VERSION!r}，实际为 {data['version']!r}")

    # 任意层级的 weights（items[*].weights 等）
    for path in _scan_key(data, "weights"):
        if path == "$.weights":
            continue  # 顶层已单独报过
        add(
            "WEIGHTS",
            f"{path} 出现多余字段 weights；服务端按 target + direction 自动计分，请删除",
        )

    raw_items = data.get("items")
    if not isinstance(raw_items, list):
        add("SCHEMA", "items 必须是数组")
        raw_items = []

    items = []
    for idx, entry in enumerate(raw_items):
        if isinstance(entry, dict):
            items.append((idx, entry))
        else:
            add("SCHEMA", f"items[{idx}] 必须是对象")

    seen_ids = {}
    seen_texts = {}
    seen_norm_texts = {}
    actual_id_order = []
    actual_system_counts = Counter()
    actual_target_counts = Counter()
    actual_direction_counts = Counter()
    actual_facets_by_target = defaultdict(Counter)
    text_cache = []  # list[(id_or_where, text)]

    for idx, it in items:
        raw_id = it.get("id")
        where = f"items[{idx}]"
        if isinstance(raw_id, str) and raw_id:
            where += f"（{raw_id}）"

        # ---- 字段集合：只允许六个字段；weights 单独报错，避免重复 ----
        keys = set(it)
        missing = [k for k in ITEM_KEYS if k not in keys]
        extra = sorted(k for k in keys if k not in ITEM_KEYS and k != "weights")
        if missing:
            add("SCHEMA", f"{where} 缺少字段：{'、'.join(missing)}")
        if extra:
            add(
                "SCHEMA",
                f"{where} 出现多余字段：{'、'.join(extra)}（只允许：{'、'.join(ITEM_KEYS)}）",
            )

        # ---- 字段类型 ----
        for field in ("id", "system", "target", "facet", "text"):
            if field in it and not isinstance(it[field], str):
                add("SCHEMA", f"{where} 的 {field} 必须是字符串")
        if "text" in it and isinstance(it["text"], str) and not it["text"].strip():
            add("TEXT", f"{where} 的 text 为空")

        direction = it.get("direction")
        direction_ok = type(direction) is int and direction in (1, -1)
        if not direction_ok:
            add(
                "DIRECTION",
                f"{where} 的 direction 必须是整数 1 或 -1，实际为 {direction!r}",
            )

        item_id = raw_id if isinstance(raw_id, str) else None
        system = it.get("system") if isinstance(it.get("system"), str) else None
        target = it.get("target") if isinstance(it.get("target"), str) else None
        facet = it.get("facet") if isinstance(it.get("facet"), str) else None
        text = it.get("text") if isinstance(it.get("text"), str) else None

        # ---- ID：唯一、在清单内、与 target 对应 ----
        if item_id is not None:
            actual_id_order.append(item_id)
            if item_id in seen_ids:
                add(
                    "ID",
                    f"{where} 的 id {item_id!r} 重复（首次出现在 items[{seen_ids[item_id]}]）",
                )
            else:
                seen_ids[item_id] = idx
            expected_target = EXPECTED_ID_TARGET.get(item_id)
            if expected_target is None:
                add("ID", f"{where} 的 id {item_id!r} 不在约定题目清单中")
            elif target is not None and expected_target != target:
                add(
                    "ID",
                    f"{where} 的 id {item_id!r} 应属于 target {expected_target!r}，实际为 {target!r}",
                )

        # ---- system / target 合法性与匹配 ----
        system_ok = system in SYSTEM_TARGETS if system is not None else False
        target_ok = target in TARGET_SYSTEM if target is not None else False
        if system is not None and not system_ok:
            add(
                "TARGET",
                f"{where} 的 system {system!r} 不合法（允许：{'、'.join(SYSTEM_TARGETS)}）",
            )
        if target is not None and not target_ok:
            add("TARGET", f"{where} 的 target {target!r} 不合法")
        elif target is not None and system_ok and TARGET_SYSTEM[target] != system:
            add(
                "TARGET",
                f"{where} 的 system {system!r} 与 target {target!r} 不匹配（应为 {TARGET_SYSTEM[target]!r}）",
            )

        # ---- 计数（只统计合法取值，便于定位） ----
        if system_ok:
            actual_system_counts[system] += 1
        if target_ok:
            actual_target_counts[target] += 1
            if facet is not None:
                actual_facets_by_target[target][facet] += 1
        if target_ok and direction_ok:
            actual_direction_counts[(target, direction)] += 1

        # ---- facet 与 target / direction 对应 ----
        if target_ok and facet is not None:
            allowed = allowed_facets(target, direction if direction_ok else None)
            if allowed and facet not in allowed:
                add(
                    "FACET",
                    f"{where} 的 facet {facet!r} 与 target {target} / direction {direction!r} "
                    f"不匹配（允许：{'、'.join(sorted(allowed))}）",
                )

        # ---- 题干文本 ----
        if text is not None and text.strip():
            if text != text.strip():
                add("TEXT", f"{where} 的 text 首尾含多余空白")
            if any(ch in text for ch in ("\n", "\r", "\t")):
                add("TEXT", f"{where} 的 text 不能包含换行或制表符")

            han = len(HAN_RE.findall(text))
            total = len(text)
            if not (MIN_HAN <= han <= MAX_HAN):
                add(
                    "TEXT",
                    f"{where} 汉字数 {han} 不在 {MIN_HAN}–{MAX_HAN} 范围（共 {total} 字）",
                )
            if not (MIN_TOTAL <= total <= MAX_TOTAL):
                add("TEXT", f"{where} 总字数 {total} 不在 {MIN_TOTAL}–{MAX_TOTAL} 范围")
            if "我" not in text:
                add("TEXT", f"{where} 未使用第一人称（缺少“我”）")
            if not text.endswith("。"):
                add("TEXT", f"{where} 应以句号“。”结尾（单句陈述）")
            for ch in ("？", "?", "！", "!", "；", ";"):
                if ch in text:
                    add("TEXT", f"{where} 含不适用标点 {ch!r}；题干应为单句陈述")
                    break
            latin = sorted(set(LATIN_RE.findall(text)))
            if latin:
                add(
                    "TEXT",
                    f"{where} 含拉丁字母 {''.join(latin)!r}；不得出现类型字母或系统名",
                )
            for term in FORBIDDEN_META_TERMS:
                if term in text:
                    add(
                        "TEXT",
                        f"{where} 含系统/测评元词 {term!r}；用户答题时不应看到维度或系统标签",
                    )
            for term in EXTREME_TERMS:
                if term in text:
                    add("TEXT", f"{where} 含绝对化/极端化措辞 {term!r}")
            match = DOUBLE_NEG_RE.search(text)
            if match:
                add("TEXT", f"{where} 疑似双重否定：{match.group(0)!r}")
            match = MULTI_BARREL_RE.search(text)
            if match:
                warn(
                    "TEXT",
                    f"{where} 含连接词 {match.group(0)!r}，请人工确认没有把两个问题合并成一题",
                )

            if text in seen_texts:
                add(
                    "TEXT",
                    f"{where} 的 text 与 items[{seen_texts[text]}] 完全重复",
                )
            else:
                seen_texts[text] = idx
            norm = "".join(HAN_RE.findall(text))
            if norm in seen_norm_texts and seen_norm_texts[norm] != idx:
                add(
                    "TEXT",
                    f"{where} 的 text 与 items[{seen_norm_texts[norm]}] 仅标点/空白不同，视为重复",
                )
            else:
                seen_norm_texts.setdefault(norm, idx)
            text_cache.append((item_id or where, text))

    # ---- 总量与结构计数 ----
    if len(raw_items) != len(EXPECTED_IDS):
        add("COUNT", f"总题量应为 {len(EXPECTED_IDS)}，实际为 {len(raw_items)}")

    for system, expected in EXPECTED_SYSTEM_COUNTS.items():
        actual = actual_system_counts.get(system, 0)
        if actual != expected:
            add("COUNT", f"{system} 题量应为 {expected}，实际为 {actual}")
    for system in actual_system_counts:
        if system not in EXPECTED_SYSTEM_COUNTS:
            add("COUNT", f"出现预期之外的 system {system!r}")

    for target, expected in EXPECTED_TARGET_COUNTS.items():
        actual = actual_target_counts.get(target, 0)
        if actual != expected:
            add("COUNT", f"target {target} 题量应为 {expected}，实际为 {actual}")
    for target in actual_target_counts:
        if target not in EXPECTED_TARGET_COUNTS:
            add("COUNT", f"出现预期之外的 target {target!r}")

    # ---- 缺失 / 多余 / 顺序 ----
    missing_ids = [i for i in EXPECTED_IDS if i not in seen_ids]
    if missing_ids:
        add("ID", f"缺少约定题目：{'、'.join(missing_ids)}")
    unexpected_ids = [
        i for i in actual_id_order if i not in EXPECTED_ID_TARGET
    ]
    if unexpected_ids:
        add("ID", f"出现约定之外的题目 id：{'、'.join(unexpected_ids)}")
    if (
        actual_id_order != EXPECTED_IDS
        and not missing_ids
        and not unexpected_ids
        and len(actual_id_order) == len(EXPECTED_IDS)
    ):
        warn("ID", "id 顺序与约定清单不同（不影响计分，仅作提醒）")

    # ---- direction 分布：BIG_N 6 正 6 反；ATTACH 焦虑 3+/2-、回避 2+/3-；DISC/RIASEC 全 + ----
    for target, expected_dirs in EXPECTED_DIRECTION_COUNTS.items():
        for direction, expected_n in expected_dirs.items():
            actual_n = actual_direction_counts.get((target, direction), 0)
            if actual_n != expected_n:
                add(
                    "DIRECTION",
                    f"target {target} 的 direction={direction:+d} 应为 {expected_n} 题，实际为 {actual_n}",
                )
        for direction in (1, -1):
            if direction not in expected_dirs and actual_direction_counts.get((target, direction), 0):
                add(
                    "DIRECTION",
                    f"target {target} 不应出现 direction={direction:+d}（应全部为 +1）",
                )

    # ---- BIG_N facet 覆盖：六种各 2 题（长题量下每个 facet 仍能被采样） ----
    expected_big_facets = Counter(
        {name: 2 for name in BIGN_POSITIVE_FACETS + BIGN_STABILITY_FACETS}
    )
    actual_big_facets = Counter(actual_facets_by_target.get("BIG_N", Counter()))
    if actual_big_facets != expected_big_facets:
        add(
            "FACET",
            "BIG_N 的 facet 应覆盖六种各 2 题"
            f"（{'、'.join(BIGN_POSITIVE_FACETS)} / {'、'.join(BIGN_STABILITY_FACETS)}），"
            f"实际为 {dict(actual_big_facets)}",
        )

    # ---- 汇总 ----
    han_lengths = [len(HAN_RE.findall(t)) for _, t in text_cache]
    total_lengths = [len(t) for _, t in text_cache]
    summary = {
        "total": len(raw_items),
        "system_counts": dict(actual_system_counts),
        "target_counts": dict(actual_target_counts),
        "direction_counts_by_target": {
            t: {1: actual_direction_counts.get((t, 1), 0), -1: actual_direction_counts.get((t, -1), 0)}
            for t in EXPECTED_TARGET_COUNTS
        },
        "total_positive": sum(n for (t, d), n in actual_direction_counts.items() if d == 1),
        "total_negative": sum(n for (t, d), n in actual_direction_counts.items() if d == -1),
        "facets_by_target": {
            t: [f for f in canonical_facets(t) if f in actual_facets_by_target.get(t, Counter())]
            + sorted(set(actual_facets_by_target.get(t, Counter())) - set(canonical_facets(t)))
            for t in EXPECTED_TARGET_COUNTS
        },
        "text_count": len(text_cache),
        "unique_texts": len({t for _, t in text_cache}),
        "han_min": min(han_lengths) if han_lengths else None,
        "han_max": max(han_lengths) if han_lengths else None,
        "total_min": min(total_lengths) if total_lengths else None,
        "total_max": max(total_lengths) if total_lengths else None,
        "weights_found": weights_found,
    }
    return errors, warnings, summary


# ---------------------------------------------------------------------------
# 输出
# ---------------------------------------------------------------------------


def _configure_stdout():
    """尽量把输出切到 UTF-8，避免 Windows 控制台代码页导致中文报错。"""
    for stream in (sys.stdout, sys.stderr):
        try:
            if hasattr(stream, "reconfigure"):
                stream.reconfigure(encoding="utf-8", errors="replace")
        except Exception:
            pass


def _print_summary(summary):
    print("\n[数据概览]")
    print(f"  总题量：{summary['total']}（预期 {len(EXPECTED_IDS)}）")
    sys_line = "  ".join(
        f"{s}={summary['system_counts'].get(s, 0)}" for s in SYSTEM_TARGETS
    )
    print(f"  系统分布：{sys_line}")
    print(
        "  方向合计：+1="
        f"{summary['total_positive']} 题 / -1={summary['total_negative']} 题"
    )
    print("  各 target 分布：")
    for target in EXPECTED_TARGET_COUNTS:
        d = summary["direction_counts_by_target"].get(target, {1: 0, -1: 0})
        facets = "、".join(summary["facets_by_target"].get(target, [])) or "—"
        print(
            f"    {target:<11} {summary['target_counts'].get(target, 0):>2} 题   "
            f"+1={d.get(1, 0)}  -1={d.get(-1, 0)}   facet={facets}"
        )
    if summary["text_count"]:
        print(
            "  题干长度：汉字 "
            f"{summary['han_min']}–{summary['han_max']} 字（要求 {MIN_HAN}–{MAX_HAN}）；"
            f"含标点 {summary['total_min']}–{summary['total_max']} 字（上限 {MAX_TOTAL}）；"
            f"唯一题干 {summary['unique_texts']}/{summary['text_count']}"
        )
    weights_note = "检测到 weights 字段（见错误详情）" if summary["weights_found"] else "未发现 weights 字段"
    print(
        f"  字段：每题仅允许 {' / '.join(ITEM_KEYS)}（共 {len(ITEM_KEYS)} 个）；{weights_note}"
    )


def main(argv=None):
    _configure_stdout()
    args = list(sys.argv[1:] if argv is None else argv)
    if args and args[0] in ("-h", "--help"):
        print(__doc__.strip())
        return 0
    bank_path = Path(args[0]).expanduser().resolve() if args else DEFAULT_BANK

    print("=" * 68)
    print("心象 EIDOLON · 人格星图｜AI 多体系交叉题库校验")
    print("=" * 68)
    print(f"题库文件：{bank_path}")
    scale_note = " / ".join(
        f"{i + 1} {label}" for i, label in enumerate(SCALE_LABELS)
    )
    print(f"量表契约：{scale_note}（产品侧固定，按严格 schema 不写入 JSON）")

    if not bank_path.is_file():
        print(f"\n❌ 找不到题库文件：{bank_path}")
        return 2

    data, load_errors = load_bank(bank_path)
    if data is None:
        print("\n[错误详情]")
        for i, (code, msg) in enumerate(load_errors, 1):
            print(f"  {i:>2}. [{code}] {msg}")
        print("\n❌ 校验未通过：JSON 无法解析，后续校验未执行。")
        return 1

    item_errors, warnings, summary = validate_bank(data)
    errors = load_errors + item_errors

    _print_summary(summary)

    print("\n[校验项]")
    failed_codes = {code for code, _ in errors}
    for code, title in CHECKS:
        mark = "❌" if code in failed_codes else "✅"
        print(f"  {mark} {title}")

    if errors:
        print(f"\n[错误详情] 共 {len(errors)} 项")
        for i, (code, msg) in enumerate(errors, 1):
            print(f"  {i:>2}. [{code}] {msg}")
    if warnings:
        print(f"\n[提醒] 共 {len(warnings)} 项（不影响通过，建议人工复核）")
        for i, (code, msg) in enumerate(warnings, 1):
            print(f"  {i:>2}. [{code}] {msg}")

    if errors:
        print(f"\n❌ 校验未通过：{len(errors)} 项错误。")
        return 1

    print(
        f"\n✅ 全部 {len(CHECKS)} 项校验通过：共 {summary['total']} 题，"
        "可用于 5/10/15 分钟版本的交叉测评。"
    )
    return 0


if __name__ == "__main__":
    sys.exit(main())
