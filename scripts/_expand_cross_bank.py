# -*- coding: utf-8 -*-
"""One-off: expand the cross-system bank from 26 to 50 items so the
longer AI-agent plans (44/60/76) never have to repeat a question in
local-fallback mode."""
import json
from collections import Counter, defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
BANK = ROOT / "Data" / "mbti-cross-bank.json"

NEW = [
    # BIG_N: one more item for each facet (now 2 per facet, 6 positive / 6 reverse)
    dict(id="BIGN-07", system="BIG_N", target="BIG_N", direction=1, facet="情绪波动",
         text="生活节奏一被打乱，我心里就容易发慌，做事也难以集中精神。"),
    dict(id="BIGN-08", system="BIG_N", target="BIG_N", direction=1, facet="压力敏感",
         text="面对突如其来的临时任务，我会先感到一阵紧绷，需要缓一会儿才能投入。"),
    dict(id="BIGN-09", system="BIG_N", target="BIG_N", direction=1, facet="忧虑反刍",
         text="白天说错一句话，回家后我还会反复回想当时的场景，久久放不下。"),
    dict(id="BIGN-10", system="BIG_N", target="BIG_N", direction=-1, facet="情绪稳定",
         text="遇到突发状况时，我通常能稳住情绪，按部就班地处理眼前的问题。"),
    dict(id="BIGN-11", system="BIG_N", target="BIG_N", direction=-1, facet="压力复原",
         text="和他人发生争执后，我一般睡一觉就能放下，第二天照常与对方相处。"),
    dict(id="BIGN-12", system="BIG_N", target="BIG_N", direction=-1, facet="松弛感",
         text="周末没有安排时，我能自在地发发呆、看看云，享受什么都不用赶的时光。"),
    # DISC: two more items per style
    dict(id="DISC-D-03", system="DISC", target="DISC_D", direction=1, facet="掌控",
         text="遇到大家拿不定主意的时候，我愿意站出来拿主意，把下一步安排清楚。"),
    dict(id="DISC-D-04", system="DISC", target="DISC_D", direction=1, facet="掌控",
         text="当目标已经明确时，我习惯直接分配任务，盯着进度直到把事情办成。"),
    dict(id="DISC-I-03", system="DISC", target="DISC_I", direction=1, facet="影响",
         text="在新环境里，我很容易主动和人搭话，让彼此尽快熟悉起来。"),
    dict(id="DISC-I-04", system="DISC", target="DISC_I", direction=1, facet="影响",
         text="我很享受在众人面前分享想法，用自己的热情把大家的情绪带动起来。"),
    dict(id="DISC-S-03", system="DISC", target="DISC_S", direction=1, facet="稳健",
         text="身边人遇到烦心事时，我愿意安静地陪着，让对方慢慢把话说完。"),
    dict(id="DISC-S-04", system="DISC", target="DISC_S", direction=1, facet="稳健",
         text="我习惯做事留有余地，遇到变化时先稳住团队的情绪，再一步步调整。"),
    dict(id="DISC-C-03", system="DISC", target="DISC_C", direction=1, facet="严谨",
         text="做重要的事之前，我喜欢先列好清单和步骤，再按计划逐一完成。"),
    dict(id="DISC-C-04", system="DISC", target="DISC_C", direction=1, facet="严谨",
         text="看到报告里有数字对不上，我会忍不住回头查清原因，哪怕多花些时间。"),
    # RIASEC: one more item per interest type
    dict(id="RIASEC-R-02", system="RIASEC", target="RIASEC_R", direction=1, facet="现实型",
         text="一到周末，我就想出门种花、修整院子或徒步，和真实的大自然待在一起。"),
    dict(id="RIASEC-I-02", system="RIASEC", target="RIASEC_I", direction=1, facet="研究型",
         text="遇到没有定论的问题，我爱查资料、做对比，直到把其中的道理推敲明白。"),
    dict(id="RIASEC-A-02", system="RIASEC", target="RIASEC_A", direction=1, facet="艺术型",
         text="逛展览或看电影时，我常被独特的表现方式打动，回来也想试着创作点什么。"),
    dict(id="RIASEC-S-02", system="RIASEC", target="RIASEC_S", direction=1, facet="社会型",
         text="看到新同事不太适应环境，我愿意主动带一带，帮他熟悉流程、融入大家。"),
    dict(id="RIASEC-E-02", system="RIASEC", target="RIASEC_E", direction=1, facet="企业型",
         text="我喜欢在讨论中提出新点子，再想办法把它推介出去，让更多人愿意加入。"),
    dict(id="RIASEC-C-02", system="RIASEC", target="RIASEC_C", direction=1, facet="常规型",
         text="我很享受把零散的表格、文件归类整理，做出一份清清楚楚的目录或台账。"),
    # ATTACH: anxiety 3+/2-, avoidance 2+/3- (5 each, direction alternating)
    dict(id="ATTACH-ANX-04", system="ATTACH", target="ATTACH_ANX", direction=1, facet="依恋焦虑",
         text="发消息给伴侣后迟迟没收到回复，我会忍不住多想，担心自己说错了什么。"),
    dict(id="ATTACH-ANX-05", system="ATTACH", target="ATTACH_ANX", direction=-1, facet="依恋焦虑",
         text="就算一段时间没和伴侣见面，我也能安心安排自己的日子，心里并不慌张。"),
    dict(id="ATTACH-AVOID-04", system="ATTACH", target="ATTACH_AVOID", direction=-1, facet="依恋回避",
         text="遇到烦心事时，我愿意向亲近的人开口求助，接受他们的关心和陪伴。"),
    dict(id="ATTACH-AVOID-05", system="ATTACH", target="ATTACH_AVOID", direction=-1, facet="依恋回避",
         text="和亲近的人闹别扭后，我愿意先开口把误会讲清楚，不想让距离一直留着。"),
]

ORDER = (
    [f"BIGN-{i:02d}" for i in range(1, 13)]
    + [f"DISC-{s}-{i:02d}" for s in "DIS C".replace(" ", "") for i in range(1, 5)]
    + [f"RIASEC-{s}-{i:02d}" for s in "RIASEC" for i in range(1, 3)]
    + [f"ATTACH-ANX-{i:02d}" for i in range(1, 6)]
    + [f"ATTACH-AVOID-{i:02d}" for i in range(1, 6)]
)

data = json.loads(BANK.read_text(encoding="utf-8"))
existing = {it["id"]: it for it in data["items"]}
for it in NEW:
    assert it["id"] not in existing, f"duplicate {it['id']}"
    existing[it["id"]] = it
assert len(existing) == len(ORDER) == 50, (len(existing), len(ORDER))
missing = [i for i in ORDER if i not in existing]
assert not missing, missing
ordered = [existing[i] for i in ORDER]
# sanity: direction balance
by_t = defaultdict(Counter)
for it in ordered:
    by_t[it["target"]][it["direction"]] += 1
print("targets:", {k: dict(v) for k, v in by_t.items()})
data["items"] = ordered
BANK.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
print("wrote", BANK, len(ordered), "items")
