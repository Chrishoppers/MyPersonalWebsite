#!/usr/bin/env python3
"""AI 行为风控 / 异常终止 / 次数扣除 的端到端验证。

针对 5092 的隔离测试实例（数据库 App_Data/mbti-integrity-test.db，脚本运行前由
_make_integrity_db.py 从主库复制），不会改动主库的演示数据。
"""
import json
import sqlite3
import sys
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import test_mbti_e2e as t  # noqa: E402

BASE = "http://127.0.0.1:5092"
t.BASE = BASE
ROOT = Path(__file__).resolve().parent.parent
TEST_DB = ROOT / "App_Data" / "mbti-integrity-test.db"

# ---- prompt -> metadata from the local banks (the public API never exposes scoring metadata) ----
CORE = json.loads((ROOT / "Data" / "mbti-core-bank.json").read_text(encoding="utf-8"))
CROSS = json.loads((ROOT / "Data" / "mbti-cross-bank.json").read_text(encoding="utf-8"))
PROMPT_META = {}
for _it in CORE["mbti"]:
    PROMPT_META[_it["text"]] = {"kind": "mbti", "axis": _it["axis"], "dir": _it["direction"], "id": _it["id"]}
for _it in CORE["attention"]:
    PROMPT_META[_it["text"]] = {"kind": "attention", "expected": _it["expected"], "id": _it["id"]}
for _it in CORE["followups"]:
    PROMPT_META[_it["text"]] = {"kind": "followup", "axis": _it["axis"], "dir": _it["direction"], "id": _it["id"]}
for _k in ("big_n", "disc", "riasec", "attach"):
    for _it in CROSS.get(_k, []):
        if isinstance(_it, dict) and _it.get("text"):
            PROMPT_META[_it["text"]] = {"kind": "cross", "id": _it.get("id")}


def meta_for(q):
    text = q["text"].strip()
    if text in PROMPT_META:
        return PROMPT_META[text]
    # live AI would not match; this test instance runs local bank, but keep a safe fallback.
    for k, v in PROMPT_META.items():
        if text and (text in k or k in text):
            return v
    return {"kind": "unknown"}


def value_for_d(d, direction):
    """d = (value - 3) * direction, so value = 3 + d * direction."""
    return 3 + d * direction


def val_from_meta(meta, d):
    return value_for_d(d, meta.get("dir", 1))


def get_state(c, pid):
    return c.request("GET", f"/api/mbti/sessions/{pid}/state")[1]


def post_answer(c, pid, q, value):
    return c.request("POST", f"/api/mbti/sessions/{pid}/answer", data={
        "questionId": q["id"], "value": int(value), "clientMs": 80
    })[1]


def start(c, mode, minutes=None):
    body = {"mode": mode, "consent": True}
    if minutes is not None:
        body["targetMinutes"] = minutes
    r = c.request("POST", "/api/mbti/sessions", data=body)[1]
    if not r.get("success"):
        raise RuntimeError(f"start {mode} failed: {r}")
    return r


def answer_until(c, pid, chooser, stop_when_terminated=True, max_answers=60, label=""):
    """chooser(q, meta, mbti_idx, total_idx) -> value. Returns (last_res, answers list, state)."""
    answers = []
    mbti_idx = 0
    last = None
    for i in range(max_answers):
        st = get_state(c, pid)
        if st.get("terminated"):
            return st, answers, True
        if st.get("done"):
            return st, answers, False
        q = st["question"]
        meta = meta_for(q)
        if meta["kind"] == "mbti":
            value = chooser(q, meta, mbti_idx, i)
            mbti_idx += 1
        elif meta["kind"] == "attention":
            value = meta.get("expected", 1)
        elif meta["kind"] == "followup":
            value = 4
        else:
            value = 4
        r = post_answer(c, pid, q, value)
        answers.append({"q": q["text"], "value": value, "meta": meta, "res": {k: r.get(k) for k in ("success", "done", "terminated", "code")}})
        last = r
        if r.get("terminated"):
            return r, answers, True
        if r.get("done"):
            return r, answers, False
    return last, answers, False


def set_demo_quota(admin, limit=20):
    u = admin.request("POST", "/api/mbti/admin/quota", data={"userId": 2, "weeklyLimit": limit, "note": "integrity test"})[1]
    assert u.get("success"), u
    rr = admin.request("POST", "/api/mbti/admin/quota/reset", data={"userId": 2})[1]
    assert rr.get("success"), rr


def demo_ov(demo):
    return demo.request("GET", "/api/mbti/overview")[1]


def main():
    admin = t.Client("admin")
    admin.login("admin", "admin123456")
    demo = t.Client("demo")
    demo.login("demo", "demo123456")

    # Locate user ids dynamically.
    dash = admin.request("GET", "/api/mbti/admin/dashboard")[1]
    demo_id = next(u["userId"] for u in dash["users"] if u["username"] == "demo")
    print("DEMO_USER_ID", demo_id)
    assert demo_id == 2

    # =====================================================================
    # 0) baseline inspection (for the cross-session test)
    # =====================================================================
    con = sqlite3.connect(str(TEST_DB))
    con.row_factory = sqlite3.Row
    base = con.execute("select * from MbtiSessions where UserId=2 and Status='completed' and IsVoided=0 and ValidityScore>=70 order by CompletedAtUtc desc limit 1").fetchone()
    print("BASELINE", {k: base[k] for k in ("Id", "PublicId", "MbtiType", "ValidityScore", "Mode")} if base else None)
    assert base is not None and base["MbtiType"] == "ENTP"
    base_type = base["MbtiType"]
    print("BASELINE_TYPE", base_type, "validity", base["ValidityScore"])

    # =====================================================================
    # 1) Fast + consistent answers must NOT be terminated (no false positive); completes standard
    # =====================================================================
    print("\n== 1) FAST CONSISTENT STANDARD ==")
    set_demo_quota(admin)
    r = start(demo, "standard")
    pid = r["publicId"]
    print("STARTED", pid, "mode", r.get("mode"))
    assert demo_ov(demo)["quota"]["used"] == 1

    def consistent_chooser(q, meta, mbti_idx, total_idx):
        return val_from_meta(meta, 1)  # direction-adjusted d = +1 on every MBTI item; no extreme flips

    last, answers, terminated = answer_until(demo, pid, consistent_chooser, label="consistent")
    print("CONSISTENT_RESULT", {"terminated": terminated, "answers": len(answers), "done": (last or {}).get("done"), "last_keys": list((last or {}).keys())[:8]})
    assert not terminated, f"false positive: consistent fast standard was terminated: {last}"
    assert last.get("done") and last.get("reportUrl"), last
    rep = demo.request("GET", f"/api/mbti/sessions/{pid}/report")[1]
    print("CONSISTENT_REPORT", rep.get("success"), rep.get("report", {}).get("validity", {}).get("score"), rep.get("report", {}).get("mbti", {}).get("type"))
    assert rep.get("success") and rep.get("report")
    ov = demo_ov(demo)
    print("AFTER_CONSISTENT", {"quota": [ov["quota"]["used"], ov["quota"]["remaining"]], "unlock": ov["unlock"]["available"]})
    assert ov["quota"]["used"] == 1
    assert ov["unlock"]["available"] is True, "base completion should unlock AI star key"
    consistent_pid = pid
    consistent_validity = rep["report"]["validity"]["score"]

    # =====================================================================
    # 2) Within-session adversarial: extreme opposite pole flips, extremely fast -> terminated
    # =====================================================================
    print("\n== 2) WITHIN-SESSION EXTREME CONTRAST ==")
    set_demo_quota(admin)
    r = start(demo, "standard")
    pid2 = r["publicId"]
    assert demo_ov(demo)["quota"]["used"] == 1

    def extreme_chooser(q, meta, mbti_idx, total_idx):
        d = 2 if mbti_idx % 2 == 0 else -2
        return val_from_meta(meta, d)

    st, answers2, terminated = answer_until(demo, pid2, extreme_chooser, label="extreme")
    print("EXTREME_RESULT", {"terminated": terminated, "answers": len(answers2), "mbti": sum(1 for a in answers2 if a["meta"]["kind"] == "mbti")})
    print("EXTREME_LAST", json.dumps({k: st.get(k) for k in ("success", "done", "terminated", "terminatedUrl", "termination", "quota", "message")}, ensure_ascii=False)[:900])
    assert terminated, "extreme rapid contradictory answers should be terminated"
    assert len(answers2) == 8, f"expected trigger at 8 answers (after min 8 MBTI), got {len(answers2)}"
    assert st.get("termination", {}).get("code") and "rapid_contradiction" in st["termination"]["code"], st.get("termination")
    assert st.get("quota", {}).get("used") == 1, f"base quota should stay deducted: {st.get('quota')}"
    term_pid = pid2
    assert not demo.request("GET", f"/api/mbti/sessions/{pid2}/report")[1].get("report")
    rep_api2 = demo.request("GET", f"/api/mbti/sessions/{pid2}/report")[1]
    print("TERMINATED_REPORT_API", {k: rep_api2.get(k) for k in ("success", "code", "message", "terminatedUrl")})
    assert rep_api2.get("code") == "terminated"

    # user-facing terminated page, test/report routes redirect to it
    stt, html, _ = demo.request("GET", f"/Mbti/Terminated/{pid2}", raw=True)
    print("TERMINATED_PAGE", stt, "len", len(html), "has_title", "止步于 AI 风控" in html, "has_email", "chris_hopper@qq.com" in html, "has_rule", "AI 行为风控在判断什么" in html)
    assert stt == 200 and "止步于 AI 风控" in html and "chris_hopper@qq.com" in html
    stt2, html2, _ = demo.request("GET", f"/Mbti/Test/{pid2}", raw=True)
    assert stt2 == 200 and "止步于 AI 风控" in html2
    stt3, html3, _ = demo.request("GET", f"/Mbti/Report/{pid2}", raw=True)
    assert stt3 == 200 and "止步于 AI 风控" in html3

    # admin viewer page shows ADMIN VIEW
    stt4, html4, _ = admin.request("GET", f"/Mbti/Terminated/{pid2}", raw=True)
    assert stt4 == 200 and "ADMIN VIEW" in html4

    ov2 = demo_ov(demo)
    print("AFTER_EXTREME", {"quota": [ov2["quota"]["used"], ov2["quota"]["remaining"]], "latestTermination": ov2.get("latestTermination"), "hist0": ov2["history"][0]})
    assert ov2["quota"]["used"] == 1 and ov2["quota"]["remaining"] == 19
    assert ov2.get("latestTermination") and ov2["latestTermination"]["publicId"] == pid2
    assert ov2["history"][0].get("isTerminated") is True and ov2["history"][0].get("status") == "terminated"
    # The earlier fast-consistent base completion unlocked an AI star key; this terminated *standard* session
    # did not consume it. That key remains available for the AI-mode termination test below.
    assert ov2["unlock"]["available"] is True

    # admin detail & evidence
    det = admin.request("GET", f"/api/mbti/admin/session/{pid2}")[1]
    print("ADMIN_DETAIL", {k: det["session"].get(k) for k in ("status", "terminationCode", "terminationTitle", "countsTowardQuota", "isAdminBypass")})
    ev = det["session"].get("terminationEvidence") or {}
    print("ADMIN_EVIDENCE", {k: ev.get(k) for k in ("ruleVersion", "triggered", "mbtiAnswers", "averageResponseMs", "fastShare", "extremeFlips", "extremeFlipRate", "halfReversal", "reversalAxes", "sameItemFlips")})
    assert det["session"]["status"] == "terminated" and det["session"]["countsTowardQuota"] is True
    assert "rapid_contradiction" in (det["session"]["terminationCode"] or "")
    assert ev.get("extremeFlips", 0) >= 3
    assert not det.get("report")

    # admin list filter + dashboard stats + CSV
    lst = admin.request("GET", "/api/mbti/admin/sessions?status=terminated&page=1&pageSize=20")[1]
    print("ADMIN_TERMINATED_LIST", lst.get("total"), [x.get("publicId") for x in lst.get("items", [])])
    assert any(x["publicId"] == pid2 for x in lst["items"])
    dash2 = admin.request("GET", "/api/mbti/admin/dashboard")[1]
    print("DASH_TERMINATED", dash2["stats"].get("terminatedSessions"), "completionRate", dash2["stats"].get("completionRate"))
    assert dash2["stats"].get("terminatedSessions", 0) >= 1
    csv = admin.request("GET", "/api/mbti/admin/export/sessions", raw=True)[1]
    assert "终止代码" in csv and pid2 in csv and "AI风控终止" in csv
    print("CSV_OK", "termination columns present")

    # void → quota released; restore → quota re-deducted
    v = admin.request("POST", f"/api/mbti/admin/session/{pid2}/void", data={"voided": True})[1]
    print("VOID_TERMINATED", v.get("message"))
    assert v.get("success")
    assert demo_ov(demo)["quota"]["used"] == 0, "void should release the deducted base count"
    v2 = admin.request("POST", f"/api/mbti/admin/session/{pid2}/void", data={"voided": False})[1]
    assert v2.get("success")
    assert demo_ov(demo)["quota"]["used"] == 1, "restore should re-apply the deduction"

    # =====================================================================
    # 3) AI mode adversarial: star key consumed + extra base count deducted
    # =====================================================================
    print("\n== 3) AI MODE TERMINATION (STAR KEY + EXTRA BASE DEDUCTION) ==")
    set_demo_quota(admin)
    ov3 = demo_ov(demo)
    print("BEFORE_AI", {"quota_used": ov3["quota"]["used"], "unlock": ov3["unlock"]["available"]})
    assert ov3["unlock"]["available"] is True
    r = start(demo, "ai", 5)
    pid3 = r["publicId"]
    print("STARTED_AI", pid3, "used_after_start", demo_ov(demo)["quota"]["used"])
    assert demo_ov(demo)["quota"]["used"] == 0

    def extreme_ai_chooser(q, meta, mbti_idx, total_idx):
        d = 2 if mbti_idx % 2 == 0 else -2
        return val_from_meta(meta, d)

    st3, answers3, terminated3 = answer_until(demo, pid3, extreme_ai_chooser, max_answers=45, label="ai-extreme")
    print("AI_TERMINATED", {"terminated": terminated3, "answers": len(answers3), "mbti": sum(1 for a in answers3 if a["meta"]["kind"] == "mbti"), "total_idx": len(answers3)})
    print("AI_LAST", json.dumps({k: st3.get(k) for k in ("success", "terminated", "terminatedUrl", "termination", "quota")}, ensure_ascii=False)[:900])
    assert terminated3, "extreme AI session should be terminated after enough MBTI items"
    assert st3.get("termination", {}).get("code", "").find("rapid_contradiction") >= 0, st3.get("termination")
    t3 = st3["termination"]
    assert t3.get("starKeyConsumed") is True and t3.get("baseCountDeducted") is True
    ov4 = demo_ov(demo)
    print("AFTER_AI_TERMINATION", {"quota": [ov4["quota"]["used"], ov4["quota"]["remaining"]], "unlock": ov4["unlock"]["available"]})
    assert ov4["quota"]["used"] == 1, f"AI abnormal termination must deduct 1 base count: {ov4['quota']}"
    assert ov4["unlock"]["available"] is False, "star key must remain consumed"
    ai_pid = pid3

    # =====================================================================
    # 4) Cross-session anomaly only: fast + opposite historical type + 2 extreme flips
    # =====================================================================
    print("\n== 4) CROSS-SESSION ANOMALY ==")
    # make sure baseline is still ENTP with validity >=70 and our fast consistent report wasn't used
    base2 = con.execute("select MbtiType,ValidityScore,PublicId from MbtiSessions where UserId=2 and Status='completed' and IsVoided=0 and ValidityScore>=70 order by CompletedAtUtc desc limit 1").fetchone()
    print("CROSS_BASELINE", dict(base2) if base2 else None, "| consistent report validity:", consistent_validity)
    assert base2 is not None and base2["MbtiType"] == "ENTP"
    set_demo_quota(admin)
    r = start(demo, "standard")
    pid4 = r["publicId"]

    # baseline ENTP -> target opposite signs: E->-1, N->+1, T->-1, P->+1
    opposite = {"EI": -1, "SN": 1, "TF": -1, "JP": 1}

    def cross_chooser(q, meta, mbti_idx, total_idx):
        axis = meta.get("axis")
        target = opposite.get(axis, 1)
        # Put exactly two extreme flips early on (mb-answers 0/1 and 6/7), everything else moderate & opposite.
        if mbti_idx == 0:
            d = 2
        elif mbti_idx == 1:
            d = -2
        elif mbti_idx == 6:
            d = 2
        elif mbti_idx == 7:
            d = -2
        else:
            d = target
        return val_from_meta(meta, d)

    st4, answers4, terminated4 = answer_until(demo, pid4, cross_chooser, max_answers=30, label="cross")
    mbti4 = sum(1 for a in answers4 if a["meta"]["kind"] == "mbti")
    print("CROSS_RESULT", {"terminated": terminated4, "answers": len(answers4), "mbti": mbti4})
    print("CROSS_TERMINATION", json.dumps(st4.get("termination"), ensure_ascii=False)[:1200])
    if terminated4:
        det4 = admin.request("GET", f"/api/mbti/admin/session/{pid4}")[1]
        ev4 = det4["session"].get("terminationEvidence") or {}
        print("CROSS_EVIDENCE", {k: ev4.get(k) for k in ("triggered", "reversalAxes", "sameItemFlips", "sameItemOverlap", "extremeFlips", "halfReversal", "baselineType", "baselineValidity", "currentAxisMeans")})
        codes4 = (st4.get("termination") or {}).get("code", "")
        assert "cross_session_anomaly" in codes4, f"expected cross-session trigger, got {codes4}"
        assert ev4.get("reversalAxes", 0) >= 2 and ev4.get("baselineType") == "ENTP"
        cross_pid = pid4
    else:
        print("CROSS_NOT_TRIGGERED; last:", json.dumps(st4, ensure_ascii=False)[:300])
        raise AssertionError("cross-session anomaly pattern did not terminate")

    # =====================================================================
    # 5) Administrator exemption: same extreme pattern must NOT terminate
    # =====================================================================
    print("\n== 5) ADMIN EXEMPTION ==")
    r = start(admin, "ai", 5)
    admin_pid = r["publicId"]
    def admin_extreme_chooser(q, meta, mbti_idx, total_idx):
        d = 2 if mbti_idx % 2 == 0 else -2
        return val_from_meta(meta, d)
    last_a, answers_a, terminated_a = answer_until(admin, admin_pid, admin_extreme_chooser, max_answers=24, label="admin")
    mbti_a = sum(1 for a in answers_a if a["meta"]["kind"] == "mbti")
    print("ADMIN_RESULT", {"terminated": terminated_a, "answers": len(answers_a), "mbti": mbti_a, "done": (last_a or {}).get("done"), "success": (last_a or {}).get("success")})
    assert not terminated_a, "admin must be exempt from integrity termination"
    assert mbti_a >= 8, "admin should have answered many MBTI items without termination"
    deta = admin.request("GET", f"/api/mbti/admin/session/{admin_pid}")[1]
    assert deta["session"]["status"] == "in_progress" and deta["session"].get("terminationCode") is None
    admin_dash = admin.request("GET", "/api/mbti/admin/dashboard")[1]
    admin_u = next(u for u in admin_dash["users"] if u["username"] == "admin")
    print("ADMIN_USER", {"used": admin_u["used"], "unlimited": admin_u["unlimited"]})
    assert admin_u["unlimited"] is True and admin_u["used"] == 0
    dele = admin.request("DELETE", f"/api/mbti/admin/session/{admin_pid}")[1]
    print("ADMIN_CLEANUP", dele.get("success"))

    # =====================================================================
    # 6) Copy / legal checks
    # =====================================================================
    print("\n== 6) COPY & LEGAL ==")
    for path in ("/Mbti", "/Mbti/Privacy", "/Mbti/Disclaimer"):
        txt = demo.request("GET", path, raw=True)[1]
        has_risk = "AI 行为风控" in txt or "AI 行为风控" in txt
        has_anchor = 'id="integrity"' in txt
        print(path, "len", len(txt), "has_risk_copy", "AI 行为风控" in txt, "has_integrity_anchor", has_anchor)
    priv = demo.request("GET", "/Mbti/Privacy", raw=True)[1]
    disc = demo.request("GET", "/Mbti/Disclaimer", raw=True)[1]
    assert 'id="integrity"' in priv and 'id="integrity"' in disc
    assert "AI 行为风控" in priv and "AI 行为风控" in disc
    # start modal risk copy is in landing HTML (inert until opened)
    landing = demo.request("GET", "/Mbti", raw=True)[1]
    assert "AI 行为风控提示" in landing and "管理员账号除外" in landing
    print("LEGAL_OK")

    print("\nALL INTEGRITY CHECKS PASSED")
    print(json.dumps({"consistentPid": consistent_pid, "terminatedPid": term_pid, "aiTerminatedPid": ai_pid, "crossPid": cross_pid}, ensure_ascii=False))


if __name__ == "__main__":
    main()
