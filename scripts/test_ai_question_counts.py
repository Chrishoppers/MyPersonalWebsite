#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""AI 智能体题量扩容 QA.

Verifies, against an isolated test instance with no live AI key:
  * overview settings advertise the new durations (44 / 60 / 76, minEarly 14 / 20 / 26)
  * generated plans have the expected system/target mix, attention count and direction balance
  * local-fallback core questions are unique for the whole session (no repeats)
  * the whole session can be completed (AI-30/40/50) and reports succeed
  * AI-30 refuses early finish before 14 answers and accepts it at 14

Env:
  MBTI_TEST_BASE  default http://127.0.0.1:5091
  MBTI_TEST_DB    default <repo>/App_Data/mbti-qcount-test.db
"""
import json
import os
import sqlite3
import sys
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "scripts"))
import test_mbti_e2e as e2e  # noqa: E402

e2e.BASE = os.environ.get("MBTI_TEST_BASE", "http://127.0.0.1:5091").rstrip("/")
DB = Path(os.environ.get("MBTI_TEST_DB", ROOT / "App_Data" / "mbti-qcount-test.db"))
CORE = json.loads((ROOT / "Data" / "mbti-core-bank.json").read_text(encoding="utf-8"))
ATT_EXPECTED = {a["id"]: a["expected"] for a in CORE["attention"]}
PATTERN = [4, 2, 5, 1, 3, 4, 2, 5, 3, 1]

AXES = ["EI", "SN", "TF", "JP"]
DISC = ["DISC_D", "DISC_I", "DISC_S", "DISC_C"]
RIASEC = ["RIASEC_R", "RIASEC_I", "RIASEC_A", "RIASEC_S", "RIASEC_E", "RIASEC_C"]


def expected_targets(per_axis, disc, riasec, bign, attach):
    out = {a: per_axis for a in AXES}
    out.update({d: disc for d in DISC})
    out.update({r: riasec for r in RIASEC})
    out["BIG_N"] = bign
    out["ATTACH_ANX"] = attach
    out["ATTACH_AVOID"] = attach
    return Counter(out)


CASES = [
    # minutes, core total, per-axis, DISC, RIASEC, BIG_N, ATTACH, content total, minEarly
    (30, 44, 4, 2, 1, 4, 3, 40, 14),
    (40, 60, 5, 3, 2, 6, 3, 56, 20),
    (50, 76, 6, 4, 2, 10, 5, 72, 26),
]


def check(cond, msg):
    if not cond:
        raise AssertionError(msg)
    print("  ok:", msg)


def main():
    admin = e2e.Client("admin-qcount")
    admin.login("admin", "admin123456")
    ov = admin.api("GET", "/api/mbti/overview")
    durations = (ov.get("settings") or {}).get("aiDurations") or []
    got = {d["minutes"]: (d["questions"], d["minEarlyFinish"]) for d in durations}
    print("aiDurations:", json.dumps(got, ensure_ascii=False))
    check(got == {30: (44, 14), 40: (60, 20), 50: (76, 26)}, "overview 题量/最低提前生成数已更新")
    check((ov.get("settings") or {}).get("maxFollowUps") == 2, "最多 2 道边界追问不变")

    created = []
    try:
        for (minutes, total, per_axis, disc, riasec, bign, attach, content_total, min_early) in CASES:
            label = f"AI-{minutes}min"
            print(f"\n=== {label} ===")
            r = admin.api("POST", "/api/mbti/sessions", {"mode": "ai", "consent": True, "targetMinutes": minutes})
            pid = r["publicId"]
            created.append(pid)
            st = admin.api("GET", f"/api/mbti/sessions/{pid}/state")
            prog = st["progress"]
            check(prog["planned"] == total, f"state.planned == {total} (got {prog['planned']})")
            check(prog["minEarlyFinish"] == min_early, f"state.minEarlyFinish == {min_early}")
            check(prog["planned"] == total, f"state.planned == {total}")
            check(prog.get("remainingSec") == minutes * 60, f"倒计时为 {minutes * 60}s")
            check(st["question"]["plannedTotal"] == total, f"question.plannedTotal == {total}")

            con = sqlite3.connect(DB)
            row = con.execute(
                "select PlanJson, CoreTarget, FollowUpTarget from MbtiSessions where PublicId=?", (pid,)
            ).fetchone()
            con.close()
            plan = json.loads(row[0])
            kinds = Counter((e.get("Kind") or e.get("kind")) for e in plan)
            targets = Counter(e.get("Target") or e.get("Axis") or e.get("target") or e.get("axis") for e in plan if (e.get("Kind") or e.get("kind")) != "attention")
            att_ids = [e.get("BankItemId") or e.get("bankItemId") for e in plan if (e.get("Kind") or e.get("kind")) == "attention"]
            directions = [(e.get("Target") or e.get("Axis") or e.get("target") or e.get("axis"), e.get("Direction") or e.get("direction")) for e in plan if (e.get("Kind") or e.get("kind")) != "attention"]
            print("  plan:", len(plan), dict(kinds), "attention:", att_ids)
            print("  targets:", dict(sorted(targets.items())))
            check(len(plan) == total and row[1] == total and row[2] in (0, 2), f"核心 {total} 题 + 最多 2 追问（追问候选在核心结束前可为 0）")
            check(dict(kinds) == {"mbti": per_axis * 4, "cross": content_total - per_axis * 4, "attention": 4}, f"kind 配比 {per_axis * 4} MBTI + {content_total - per_axis * 4} 交叉 + 4 注意力")
            check(targets == expected_targets(per_axis, disc, riasec, bign, attach), "target 分布与设计一致")
            check(len(att_ids) == 4 and len(set(att_ids)) == 4, "4 道注意力题互不重复")
            exps = [ATT_EXPECTED.get(a) for a in att_ids]
            check(all(v in (1, 5, 2, 3, 4) for v in exps), "注意力 expected 合法")
            check(1 in exps and 5 in exps and any(v in (2, 3, 4) for v in exps), "至少包含 1 道期望 1、1 道期望 5、1 道指令型（2/3/4）")
            for ax in AXES:
                ad = Counter(d for tt, d in directions if tt == ax)
                check(abs(ad.get(1, 0) - ad.get(-1, 0)) <= 1, f"{ax} 正反方向差 ≤ 1 {dict(ad)}")
            mbti_pos = sum(1 for tt, d in directions if tt in AXES and d == 1)
            mbti_neg = sum(1 for tt, d in directions if tt in AXES and d == -1)
            check(mbti_pos == mbti_neg, f"MBTI 四轴整体方向均衡 ({mbti_pos}+ / {mbti_neg}-)")
            for t in DISC + RIASEC:
                check(all(d == 1 for tt, d in directions if tt == t), f"{t} 全部正向计分")
            for t in ("BIG_N",):
                pd = Counter(d for tt, d in directions if tt == t)
                check(pd.get(1, 0) == pd.get(-1, 0), f"{t} 正反方向均衡 {dict(pd)}")
            attach_d = Counter(d for tt, d in directions if tt in ("ATTACH_ANX", "ATTACH_AVOID"))
            check(attach_d.get(1, 0) == attach_d.get(-1, 0), f"ATTACH 焦虑+回避合计方向均衡 {dict(attach_d)}")

            print("  answering ...")
            report_url = e2e.answer_loop(admin, pid, PATTERN, 0.0, label)
            rep = e2e.fetch_report(admin, report_url)
            report = rep["report"]
            check(report.get("engine") == "local", "无 key 时使用本地心象推演引擎")
            con = sqlite3.connect(DB)
            sid = con.execute("select Id from MbtiSessions where PublicId=?", (pid,)).fetchone()[0]
            rows = con.execute(
                "select QuestionType, BankItemId, IsAttention, IsFollowUp, ExpectedValue, Axis, System, Sequence from MbtiAnswers where SessionId=? order by Sequence",
                (sid,),
            ).fetchall()
            con.close()
            core_rows = [x for x in rows if not x[2] and not x[3]]
            att_rows = [x for x in rows if x[2]]
            fu_rows = [x for x in rows if x[3]]
            core_ids = [x[1] for x in core_rows]
            print(f"  answers: total={len(rows)} core={len(core_rows)} attention={len(att_rows)} followups={len(fu_rows)}")
            check(len(core_ids) == content_total, f"核心内容题作答 {content_total} 题")
            check(all(core_ids), "本地回退的核心题全部来自题库（BankItemId 非空）")
            check(len(set(core_ids)) == content_total, f"{content_total} 道核心题互不重复（本地回退不重题）")
            check(len(att_rows) == 4 and len({x[1] for x in att_rows}) == 4, "4 道注意力题全部作答且不重复")
            check(len(fu_rows) <= 2, "追问不超过 2 题")
            check(len(rows) == total + len(fu_rows), "总作答数 == 核心题量 + 实际追问数")
            check(len(report.get("followUpNotes", [])) == len(fu_rows), "报告追问记录数与追问作答数一致")
            check(all(x[4] in (1, 5, 2, 3, 4) for x in att_rows), "注意力期望值记录正常")
            used = (report.get("systems") or {})
            check(all(k in used for k in ("bigFive", "disc", "holland", "attachment")), "报告包含大五/DISC/霍兰德/依恋")
            for name in ("bigFive", "disc", "holland", "attachment"):
                print(f"    {name}: {json.dumps(used[name], ensure_ascii=False)[:180]}")

            d = admin.api("DELETE", f"/api/mbti/admin/session/{pid}")
            created.remove(pid)
            check(d.get("success") is True, "测试会话已清理")

        print("\n=== 提前生成门槛（AI-30：必须 ≥14 题） ===")
        r = admin.api("POST", "/api/mbti/sessions", {"mode": "ai", "consent": True, "targetMinutes": 30})
        pid = r["publicId"]
        created.append(pid)
        st = admin.api("GET", f"/api/mbti/sessions/{pid}/state")
        q = st["question"]
        for n in range(1, 14):
            resp = admin.api("POST", f"/api/mbti/sessions/{pid}/answer", {"questionId": q["id"], "value": PATTERN[(n - 1) % len(PATTERN)], "clientMs": 900})
            check(not resp.get("done"), f"第 {n} 题后仍继续（共 44 题）")
            q = resp["question"]
        st2 = admin.api("GET", f"/api/mbti/sessions/{pid}/state")
        print("  after 13:", {k: st2["progress"].get(k) for k in ("answered", "planned", "minEarlyFinish", "canEarlyFinish")})
        check(st2["progress"]["answered"] == 13, "已答 13 题")
        check(st2["progress"]["canEarlyFinish"] is False, "13 题时还不能提前生成")
        status, obj, _ = admin.request("POST", f"/api/mbti/sessions/{pid}/finish", {})
        print("  finish at 13:", status, json.dumps(obj, ensure_ascii=False)[:240])
        check(isinstance(obj, dict) and obj.get("success") is False and obj.get("code") == "too_early", "第 13 题调用 finish 被拒（too_early）")
        check("14" in str(obj.get("message", "")) or "1" in str(obj.get("message", "")), "拒绝信息提示还差 1 题")
        resp = admin.api("POST", f"/api/mbti/sessions/{pid}/answer", {"questionId": q["id"], "value": 4, "clientMs": 900})
        q = resp["question"]
        st3 = admin.api("GET", f"/api/mbti/sessions/{pid}/state")
        check(st3["progress"]["answered"] == 14, "已答 14 题")
        check(st3["progress"]["canEarlyFinish"] is True, "14 题时允许提前生成")
        fin = admin.api("POST", f"/api/mbti/sessions/{pid}/finish", {})
        print("  finish at 14:", json.dumps({k: fin.get(k) for k in ("success", "reportUrl", "message")}, ensure_ascii=False))
        check(fin.get("success") is True and fin.get("reportUrl"), "第 14 题后可提前生成报告")
        rep = admin.api("GET", f"/api/mbti/sessions/{fin['reportUrl'].rstrip('/').split('/')[-1]}/report")
        check(rep.get("success") is True and rep["report"]["mbti"]["type"], "提前生成报告可正常读取")
        check(len(rep["report"].get("followUpNotes", [])) == 0, "提前生成（核心阶段）无追问记录")
        d = admin.api("DELETE", f"/api/mbti/admin/session/{pid}")
        created.remove(pid)
        check(d.get("success") is True, "提前生成测试会话已清理")

        print("\nALL AI QUESTION-COUNT CHECKS PASSED")
    finally:
        for pid in list(created):
            try:
                print("cleanup:", pid[:8], admin.api("DELETE", f"/api/mbti/admin/session/{pid}").get("success"))
            except Exception as ex:
                print("cleanup failed:", pid[:8], ex)


if __name__ == "__main__":
    main()
