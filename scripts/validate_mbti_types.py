#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""校验 Data/mbti-types.json（心象 EIDOLON · 16 型人格星图文案库）。

检查范围
--------
1. UTF-8 合法 JSON、version、16 个类型齐全且无多余类型；
2. 类型 → 头衔 / 稀有度 / rarityLabel 的精确映射；
3. 全部字段存在、非空、类型正确；
4. keywords / strengths / blindspots / growth 的数量与逐条字数；
5. chapters 恰好 4 章、icon / title / content 齐全、标题与正文长度；
6. 单字段与章节正文的「汉字数」和「非空白字符数」双口径字数范围；
7. 全库与同型内部的整句重复、关键词重复，以及 ≥10 汉字长片段重复；
8. 章节内禁忌表述、具体百分比等；
9. 各型总字数均衡度（粗略）。

用法：python scripts/validate_mbti_types.py [--verbose]
退出码：0 = 全部通过；1 = 存在错误。
"""

from __future__ import annotations

import json
import re
import sys
from collections import Counter, defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DATA_PATH = ROOT / "Data" / "mbti-types.json"

EXPECTED = {
    "INTJ": ("星图架构师", "SSR"),
    "INTP": ("真理观测者", "SR"),
    "ENTJ": ("天穹统帅", "SSR"),
    "ENTP": ("奇点辩论家", "SR"),
    "INFJ": ("深海提灯人", "SSR"),
    "INFP": ("月海吟游者", "SR"),
    "ENFJ": ("极光引路人", "SSR"),
    "ENFP": ("彗星造梦师", "R"),
    "ISTJ": ("时律守望者", "R"),
    "ISFJ": ("琥珀守护者", "R"),
    "ESTJ": ("矩阵执行官", "R"),
    "ESFJ": ("暖阳共情者", "R"),
    "ISTP": ("暗夜机械师", "SR"),
    "ISFP": ("暮色炼金师", "R"),
    "ESTP": ("闪电破局者", "SR"),
    "ESFP": ("鎏金舞台家", "R"),
}

RARITY_LABEL = {
    "SSR": "SSR · 稀有星核",
    "SR": "SR · 闪耀星核",
    "R": "R · 独特星核",
}

# 单段文本字段：(下限, 上限, 中文说明)
TEXT_RULES = {
    "tagline": (12, 22, "诗性钩子"),
    "essence": (55, 95, "核心气质与内在张力"),
    "workStyle": (65, 110, "工作 / 学习风格"),
    "relationships": (65, 110, "亲密关系与友谊"),
    "quote": (10, 24, "原创金句"),
}

# 列表字段：(单条下限, 单条上限, 条数, 说明)
LIST_RULES = {
    "keywords": (2, 5, 4, "关键词"),
    "strengths": (14, 30, 4, "天赋优势"),
    "blindspots": (16, 32, 3, "盲点代价"),
    "growth": (20, 38, 3, "成长建议"),
}

TITLE_RULE = (4, 8, "章节标题")
CONTENT_RULE = (120, 190, "章节正文")
CHAPTER_ICONS = ["🌌", "⚡", "🌑", "🌱"]
CHAPTER_KEYS = ("icon", "title", "content")
TOP_KEYS = {"version", "types"}
TYPE_STR_KEYS = (
    "title",
    "rarity",
    "rarityLabel",
    "tagline",
    "essence",
    "workStyle",
    "relationships",
    "quote",
)
TYPE_LIST_KEYS = ("keywords", "strengths", "blindspots", "growth")
TYPE_KEYS = set(TYPE_STR_KEYS) | set(TYPE_LIST_KEYS) | {"chapters"}

# 仅在正文中额外扫描的禁忌 / 越界表达（章节里明确禁止的词，及全库避免的诊断 / 统计口吻）
FORBIDDEN_ALL = [
    "MBTI 测试得分",
    "MBTI测试得分",
    "测试得分",
    "临床诊断",
    "临床",
    "诊断",
    "治疗",
    "预测未来",
    "百分比",
    "治愈率",
]
FORBIDDEN_CHAPTER_ONLY = ["MBTI", "量表", "得分", "心理疾病", "抑郁症", "焦虑症", "确诊"]
# 全库尽量不出现的「任何类型都适用」的巴纳姆式空话；命中只提示，不判错
BARNUM_HINTS = [
    "你有时外向有时内向",
    "你既理性又感性",
    "你渴望被理解",
    "每个人都",
    "所有人都会",
    "你是一个复杂的人",
]

CJK_RE = re.compile(r"[\u3400-\u4dbf\u4e00-\u9fff]")
LATIN_RE = re.compile(r"[A-Za-z]")
PERCENT_RE = re.compile(r"\d+(?:\.\d+)?\s*%")
SENT_SPLIT_RE = re.compile(r"[。！？!?；;\n]+")
NON_CJK_RE = re.compile(r"[^\u3400-\u4dbf\u4e00-\u9fff]+")


def han_count(text: str) -> int:
    """汉字个数（CJK 统一表意文字）。"""
    return len(CJK_RE.findall(text))


def compact_len(text: str) -> int:
    """非空白字符数（含标点），用于覆盖 len() 口径。"""
    return len(re.sub(r"\s+", "", text))


def short(text: str, limit: int = 46) -> str:
    text = text.replace("\n", " ")
    return text if len(text) <= limit else text[:limit] + "…"


def main() -> int:
    try:
        sys.stdout.reconfigure(encoding="utf-8")
    except Exception:
        pass

    verbose = "--verbose" in sys.argv or "-v" in sys.argv
    errors: list[str] = []
    warnings: list[str] = []

    def err(path: str, msg: str) -> None:
        errors.append(f"[{path}] {msg}")

    def warn(path: str, msg: str) -> None:
        warnings.append(f"[{path}] {msg}")

    if not DATA_PATH.exists():
        print(f"✗ 找不到数据文件：{DATA_PATH}")
        return 1

    raw = DATA_PATH.read_bytes()
    if raw.startswith(b"\xef\xbb\xbf"):
        errors.append("[文件] 含 UTF-8 BOM，建议去掉。")
        raw = raw[3:]
    try:
        text = raw.decode("utf-8")
        data = json.loads(text)
    except UnicodeDecodeError as exc:
        print(f"✗ 不是合法的 UTF-8：{exc}")
        return 1
    except json.JSONDecodeError as exc:
        print(f"✗ JSON 解析失败：{exc}")
        return 1

    print("=" * 68)
    print("心象 EIDOLON · 16 型人格文案库校验")
    print(f"文件：{DATA_PATH}  ({len(raw):,} bytes)")
    print("=" * 68)

    # ---------- 顶层 ----------
    if not isinstance(data, dict):
        print("✗ 顶层必须是 JSON 对象。")
        return 1
    for key in data:
        if key not in TOP_KEYS:
            warn("顶层", f"出现未定义字段 {key!r}。")
    if data.get("version") != "1.0":
        err("version", f"应为 '1.0'，实际 {data.get('version')!r}。")
    types = data.get("types")
    if not isinstance(types, dict):
        err("types", "缺失或不是对象。")
        print("\n".join("  " + e for e in errors))
        return 1

    got_keys = list(types.keys())
    missing = [k for k in EXPECTED if k not in types]
    extra = [k for k in got_keys if k not in EXPECTED]
    if missing:
        err("types", f"缺少类型：{', '.join(missing)}")
    if extra:
        err("types", f"出现未定义类型：{', '.join(extra)}")
    print(f"• 顶层字段：version={data.get('version')!r}，类型数={len(types)}（期望 16）")

    # 统计容器
    field_stats: dict[str, list[int]] = defaultdict(list)  # 字段 -> 各型汉字数/总汉字数
    type_totals: dict[str, int] = {}
    type_totals_compact: dict[str, int] = {}
    all_sentences: dict[str, list[str]] = defaultdict(list)  # normalized -> [type.field]
    keyword_owner: dict[str, str] = {}
    chapter_titles: dict[str, list[str]] = defaultdict(list)

    for code, (want_title, want_rarity) in EXPECTED.items():
        node = types.get(code)
        if not isinstance(node, dict):
            if node is not None:
                err(code, "类型节点必须是对象。")
            continue

        missing_keys = sorted(TYPE_KEYS - set(node))
        extra_keys = sorted(set(node) - TYPE_KEYS)
        if missing_keys:
            err(code, f"缺少字段：{missing_keys}")
        if extra_keys:
            warn(code, f"出现未定义字段：{extra_keys}")

        # 头衔 / 稀有度 / 标签映射
        if node.get("title") != want_title:
            err(f"{code}.title", f"必须为 {want_title!r}，实际 {node.get('title')!r}。")
        if node.get("rarity") != want_rarity:
            err(f"{code}.rarity", f"必须为 {want_rarity!r}，实际 {node.get('rarity')!r}。")
        want_label = RARITY_LABEL[want_rarity]
        if node.get("rarityLabel") != want_label:
            err(f"{code}.rarityLabel", f"必须为 {want_label!r}，实际 {node.get('rarityLabel')!r}。")

        # 单段文本字段
        for field, (lo, hi, desc) in TEXT_RULES.items():
            val = node.get(field)
            if not isinstance(val, str):
                err(f"{code}.{field}", f"缺失或不是字符串（{desc}）。")
                continue
            if not val.strip():
                err(f"{code}.{field}", "空值。")
                continue
            if val != val.strip():
                err(f"{code}.{field}", "首尾存在多余空白。")
            if "\n" in val or "\r" in val:
                err(f"{code}.{field}", "不应包含换行。")
            if "  " in val:
                warn(f"{code}.{field}", "包含连续空格。")
            han, comp = han_count(val), compact_len(val)
            field_stats[field].append(han)
            if not (lo <= han <= hi):
                err(f"{code}.{field}", f"汉字数 {han} 不在 {lo}–{hi}（{desc}）：{short(val)}")
            if not (lo <= comp <= hi):
                err(f"{code}.{field}", f"非空白字符数 {comp} 不在 {lo}–{hi}（{desc}）：{short(val)}")
            if LATIN_RE.search(val):
                warn(f"{code}.{field}", "含拉丁字母，请确认是否有意使用。")
            for norm in split_sentences(val):
                all_sentences[norm].append(f"{code}.{field}")

        # 列表字段
        for field, (lo, hi, count, desc) in LIST_RULES.items():
            arr = node.get(field)
            if not isinstance(arr, list):
                err(f"{code}.{field}", f"缺失或不是数组（{desc}）。")
                continue
            if len(arr) != count:
                err(f"{code}.{field}", f"应恰好 {count} 条，实际 {len(arr)} 条。")
            seen_items: set[str] = set()
            for i, item in enumerate(arr):
                p = f"{code}.{field}[{i}]"
                if not isinstance(item, str):
                    err(p, "必须是字符串。")
                    continue
                if not item.strip():
                    err(p, "空值。")
                    continue
                if item != item.strip():
                    err(p, "首尾存在多余空白。")
                if "\n" in item or "\r" in item:
                    err(p, "不应包含换行。")
                if item in seen_items:
                    err(p, f"同型内部重复：{short(item)}")
                seen_items.add(item)
                han, comp = han_count(item), compact_len(item)
                if not (lo <= han <= hi):
                    err(p, f"汉字数 {han} 不在 {lo}–{hi}（{desc}）：{short(item)}")
                if not (lo <= comp <= hi):
                    err(p, f"非空白字符数 {comp} 不在 {lo}–{hi}（{desc}）：{short(item)}")
                if field == "keywords":
                    if len(item) != han:
                        err(p, f"关键词应为纯汉字短词：{item!r}")
                    if item in keyword_owner and keyword_owner[item] != code:
                        err(p, f"关键词与 {keyword_owner[item]} 重复：{item!r}")
                    keyword_owner[item] = code
                if field in ("strengths", "blindspots", "growth"):
                    for norm in split_sentences(item):
                        all_sentences[norm].append(p)

        # chapters
        chapters = node.get("chapters")
        if not isinstance(chapters, list):
            err(f"{code}.chapters", "缺失或不是数组。")
        elif len(chapters) != 4:
            err(f"{code}.chapters", f"应恰好 4 章，实际 {len(chapters)} 章。")
        else:
            local_titles: set[str] = set()
            for i, ch in enumerate(chapters):
                p = f"{code}.chapters[{i}]"
                if not isinstance(ch, dict):
                    err(p, "章节必须是对象。")
                    continue
                for k in CHAPTER_KEYS:
                    if k not in ch:
                        err(p, f"缺少字段 {k!r}。")
                extra_ch = set(ch) - set(CHAPTER_KEYS)
                if extra_ch:
                    warn(p, f"出现未定义字段：{sorted(extra_ch)}")
                icon, title, content = ch.get("icon"), ch.get("title"), ch.get("content")
                if icon != CHAPTER_ICONS[i]:
                    err(f"{p}.icon", f"应为 {CHAPTER_ICONS[i]!r}，实际 {icon!r}。")
                if not isinstance(title, str) or not title.strip():
                    err(f"{p}.title", "缺失或为空。")
                else:
                    tlo, thi, _ = TITLE_RULE
                    if title != title.strip() or "\n" in title:
                        err(f"{p}.title", "不应含首尾空白或换行。")
                    if len(title) != han_count(title):
                        err(f"{p}.title", f"章节标题应为纯汉字：{title!r}")
                    if not (tlo <= han_count(title) <= thi):
                        err(f"{p}.title", f"字数 {han_count(title)} 不在 {tlo}–{thi}：{title!r}")
                    if title in local_titles:
                        err(f"{p}.title", f"同型内部章节标题重复：{title!r}")
                    local_titles.add(title)
                    chapter_titles[title].append(code)
                if not isinstance(content, str) or not content.strip():
                    err(f"{p}.content", "缺失或为空。")
                else:
                    clo, chi, _ = CONTENT_RULE
                    if content != content.strip():
                        err(f"{p}.content", "首尾存在多余空白。")
                    if "\n" in content or "\r" in content:
                        err(f"{p}.content", "不应包含换行。")
                    han, comp = han_count(content), compact_len(content)
                    field_stats["chapters.content"].append(han)
                    if not (clo <= han <= chi):
                        err(f"{p}.content", f"汉字数 {han} 不在 {clo}–{chi}：{short(content)}")
                    if not (clo <= comp <= chi):
                        err(f"{p}.content", f"非空白字符数 {comp} 不在 {clo}–{chi}：{short(content)}")
                    for norm in split_sentences(content):
                        all_sentences[norm].append(f"{p}")

        # 每型总字数
        total_han = 0
        total_comp = 0
        for field in ("tagline", "essence", "workStyle", "relationships", "quote"):
            v = node.get(field)
            if isinstance(v, str):
                total_han += han_count(v)
                total_comp += compact_len(v)
        for field in TYPE_LIST_KEYS:
            v = node.get(field)
            if isinstance(v, list):
                for item in v:
                    if isinstance(item, str):
                        total_han += han_count(item)
                        total_comp += compact_len(item)
        if isinstance(chapters, list):
            for ch in chapters:
                if isinstance(ch, dict) and isinstance(ch.get("content"), str):
                    total_han += han_count(ch["content"])
                    total_comp += compact_len(ch["content"])
        type_totals[code] = total_han
        type_totals_compact[code] = total_comp

    # ---------- 全库重复句子 ----------
    dup_sentences = []
    for norm, places in all_sentences.items():
        if len(places) > 1:
            dup_sentences.append((norm, places))
    for norm, places in dup_sentences:
        err("全库重复句", f"“{short(norm, 40)}” 出现 {len(places)} 次：{', '.join(places)}")

    # ---------- 章节标题跨型重复 ----------
    for title, owners in chapter_titles.items():
        if len(owners) > 1:
            warn("章节标题", f"标题“{title}”被多个类型使用：{', '.join(owners)}")

    # ---------- 禁忌 / 越界表达 ----------
    all_text_nodes = list(iter_texts(data))
    forbidden_hits = 0
    for path, value in all_text_nodes:
        for word in FORBIDDEN_ALL:
            if word in value:
                err(path, f"出现应避免的表述：{word!r}")
                forbidden_hits += 1
        if path.endswith(".content"):
            for word in FORBIDDEN_CHAPTER_ONLY:
                if word in value:
                    err(path, f"章节正文出现禁忌词：{word!r}")
                    forbidden_hits += 1
        m = PERCENT_RE.search(value)
        if m:
            err(path, f"出现具体百分比：{m.group(0)!r}")
            forbidden_hits += 1
        for hint in BARNUM_HINTS:
            if hint in value:
                warn(path, f"疑似巴纳姆式空话：{hint!r}")

    # ---------- 重复长片段（新鲜度） ----------
    corpus = "".join(
        NON_CJK_RE.sub("", v)
        for p, v in all_text_nodes
        if not p.endswith("keywords") and not p.endswith("title")
    )
    repeated: list[tuple[str, int]] = []
    for n in (12, 10):
        grams = Counter(corpus[i : i + n] for i in range(len(corpus) - n + 1))
        repeated = [(g, c) for g, c in grams.items() if c >= 2]
        repeated.sort(key=lambda x: (-x[1], x[0]))
        if repeated:
            break
    if repeated:
        for g, c in repeated[:20]:
            err("全库重复片段", f"{c} 次出现 ≥10 汉字片段：{g}")
    if verbose and repeated:
        print(f"\n• {len(repeated)} 个长片段（≥10 汉字）出现 ≥2 次，最高频：")
        for g, c in repeated[:12]:
            print(f"    {c}× {g}")

    # ---------- 汇总 ----------
    print("\n【字数统计 · 汉字数 / 非空白字符数双口径】")
    header = f"{'字段':<20}{'要求':<14}{'最小':>5}{'最大':>5}{'均值':>7}{'条数':>6}"
    print(header)
    print("-" * len(header))
    for field, (lo, hi, desc) in TEXT_RULES.items():
        vals = field_stats.get(field, [])
        if vals:
            print(f"{field:<20}{f'{lo}–{hi}':<14}{min(vals):>5}{max(vals):>5}{sum(vals)/len(vals):>7.1f}{len(vals):>6}")
    for field, (lo, hi, count, desc) in LIST_RULES.items():
        # field_stats 未按条收集，重新统计
        vals = []
        for code in EXPECTED:
            node = types.get(code, {})
            if isinstance(node, dict):
                for it in node.get(field, []) or []:
                    if isinstance(it, str):
                        vals.append(han_count(it))
        if vals:
            print(f"{field:<20}{f'{lo}–{hi}':<14}{min(vals):>5}{max(vals):>5}{sum(vals)/len(vals):>7.1f}{len(vals):>6}")
    vals = field_stats.get("chapters.content", [])
    if vals:
        print(f"{'chapters.content':<20}{'120–190':<14}{min(vals):>5}{max(vals):>5}{sum(vals)/len(vals):>7.1f}{len(vals):>6}")
    # 章节标题字数区间
    ct = []
    for code in EXPECTED:
        for ch in types.get(code, {}).get("chapters", []) or []:
            if isinstance(ch, dict) and isinstance(ch.get("title"), str):
                ct.append(han_count(ch["title"]))
    if ct:
        print(f"{'chapters.title':<20}{'4–8':<14}{min(ct):>5}{max(ct):>5}{sum(ct)/len(ct):>7.1f}{len(ct):>6}")

    # 每型总字数与均衡性
    print("\n【每型总字数（汉字）】")
    if type_totals:
        line = []
        for code in EXPECTED:
            if code in type_totals:
                line.append(f"{code} {type_totals[code]}")
        for i in range(0, len(line), 8):
            print("  " + "   ".join(line[i : i + 8]))
        lo_code = min(type_totals, key=type_totals.get)
        hi_code = max(type_totals, key=type_totals.get)
        lo_v, hi_v = type_totals[lo_code], type_totals[hi_code]
        ratio = hi_v / lo_v if lo_v else 0
        spread = (hi_v - lo_v) / (sum(type_totals.values()) / len(type_totals)) * 100
        print(f"  最少：{lo_code} {lo_v} 字 ｜ 最多：{hi_code} {hi_v} 字 ｜ 极差 {hi_v - lo_v} 字（均值的 {spread:.1f}%）｜ 最多/最少 {ratio:.3f}")
        if ratio > 1.12:
            warn("均衡性", f"各型总字数最多/最少为 {ratio:.3f}，建议压到 1.12 以内。")
        if verbose:
            print("  非空白字符总数：", ", ".join(f"{c} {type_totals_compact.get(c, 0)}" for c in EXPECTED))

    # 关键词总数
    kw_count = sum(len(types.get(c, {}).get("keywords", []) or []) for c in EXPECTED)
    print(f"\n• 关键词 {kw_count} 个 / {len(keyword_owner)} 个唯一；章节 {len(chapter_titles)} 个标题 / {len(ct)} 章")
    print(
        f"• 全库重复句：{len(dup_sentences)} 组；≥10 汉字重复长片段：{len(repeated)} 组；"
        f"禁忌 / 越界表达命中：{forbidden_hits} 处"
    )

    # ---------- 结果 ----------
    print("\n" + "=" * 68)
    if warnings:
        print(f"提示（{len(warnings)} 条）：")
        for w in warnings[:20]:
            print("  · " + w)
        if len(warnings) > 20:
            print(f"  … 另有 {len(warnings) - 20} 条")
    if errors:
        print(f"✗ 校验未通过：{len(errors)} 个错误")
        for e in errors[:60]:
            print("  ✗ " + e)
        if len(errors) > 60:
            print(f"  … 另有 {len(errors) - 60} 个错误")
        return 1
    print("✓ 校验通过：16 型结构、映射、数量、字数与原创性检查全部达标。")
    return 0


def split_sentences(text: str) -> list[str]:
    """按句末标点切分，返回归一化后的句子（只保留汉字，长度 ≥ 8 才参与查重）。"""
    out = []
    for part in SENT_SPLIT_RE.split(text):
        norm = NON_CJK_RE.sub("", part)
        if len(norm) >= 8:
            out.append(norm)
    return out


def iter_texts(data):
    """遍历全部需要做内容检查的文本节点，产出 (路径, 文本)。"""
    types = data.get("types", {}) if isinstance(data, dict) else {}
    for code, node in types.items():
        if not isinstance(node, dict):
            continue
        for key in ("tagline", "essence", "workStyle", "relationships", "quote"):
            v = node.get(key)
            if isinstance(v, str):
                yield f"{code}.{key}", v
        for key in ("keywords", "strengths", "blindspots", "growth"):
            v = node.get(key)
            if isinstance(v, list):
                for i, item in enumerate(v):
                    if isinstance(item, str):
                        yield f"{code}.{key}[{i}]", item
        chapters = node.get("chapters")
        if isinstance(chapters, list):
            for i, ch in enumerate(chapters):
                if isinstance(ch, dict):
                    for key in ("title", "content"):
                        v = ch.get(key)
                        if isinstance(v, str):
                            yield f"{code}.chapters[{i}].{key}", v


if __name__ == "__main__":
    raise SystemExit(main())
