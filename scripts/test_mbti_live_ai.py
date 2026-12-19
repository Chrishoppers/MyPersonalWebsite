#!/usr/bin/env python3
"""Verify the live-AI code path against scripts/mock_ai_server.py on a separate test instance."""
import json
import sys
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import test_mbti_e2e as t  # noqa: E402

t.BASE = "http://127.0.0.1:5088"
FLAG = Path(__file__).resolve().parent / "mock_ai_fail.flag"


def answer_all(c, pid, label, max_questions=None):
    state = c.api("GET", f"/api/mbti/sessions/{pid}/state")
    if state.get("done"):
        return state.get("reportUrl")
    q = state["question"]
    n = 0
    values = [4, 5, 4, 3, 5, 4, 2, 4, 5, 3, 4, 4, 5, 4, 3, 5, 4, 4, 2, 5]
    while True:
        n += 1
        v = values[(n - 1) % len(values)]
        txt = q["text"]
        if "从未见过任何一朵云" in txt or "倒立" in txt:
            v = 1
        elif "认真阅读每一道题" in txt or "已经读完了这道题" in txt:
            v = 5
        time.sleep(0.03)
        r = c.api("POST", f"/api/mbti/sessions/{pid}/answer", {"questionId": q["id"], "value": v, "clientMs": 30})
        if r.get("done"):
            print(f"  [{label}] done after {n} answers: {r.get('reportSummary')}")
            return r["reportUrl"]
        q = r["question"]
        if max_questions and n >= max_questions:
            fin = c.api("POST", f"/api/mbti/sessions/{pid}/finish", {})
            print(f"  [{label}] early finish after {n}: {json.dumps(fin, ensure_ascii=False)[:220]}")
            return fin.get("reportUrl")


def main():
    admin = t.Client("admin")
    admin.login("admin", "admin123456")
    d = admin.api("GET", "/api/mbti/admin/dashboard")
    print("AI STATUS", json.dumps(d["ai"], ensure_ascii=False))

    # ---- 1) AI agent mode, all live ----
    print("\n== AI AGENT · LIVE MOCK ==")
    pid = t.start_session(admin, "ai", 5)
    url = answer_all(admin, pid, "ai-live")
    r = t.fetch_report(admin, url)
    rep = r["report"]
    print("ENGINE", rep["engine"], "|", rep["engineLabel"])
    print("CHAPTER TITLES", [c["title"] for c in rep["chapters"]])
    print("SYSTEM INSIGHTS PREVIEW", {k: (v.get("summary") or "")[:34] for k, v in (rep.get("systems") or {}).items()})
    assert rep["engine"] == "deepseek", "expected deepseek engine"
    assert [c["title"] for c in rep["chapters"]][:2] == ["可能性风暴", "火花与碰撞"], "AI chapters not merged"
    assert "探索" in (rep["systems"]["bigFive"]["summary"] or "") or "开放性" in (rep["systems"]["bigFive"]["summary"] or ""), "AI bigFive insight not merged"

    det = admin.api("GET", f"/api/mbti/admin/session/{pid}")
    s = det["session"]
    logs = det["aiLogs"]
    print("SESSION TOKENS", s["promptTokens"], s["completionTokens"], "total", s["totalTokens"], "calls", s["aiCalls"], "cost", s["estimatedCost"])
    print("AI LOG STEPS", [(l["step"], l["provider"], l["promptTokens"], l["completionTokens"], l["success"]) for l in logs])
    print("REPORT GENERATED AT (detail)", det["report"].get("generatedAt"))
    assert all(l["provider"] == "deepseek" for l in logs), "all calls should be live"
    assert any(l["step"] == "report" and l["success"] for l in logs)
    assert s["promptTokens"] > 0 and s["completionTokens"] > 0
    assert det["report"]["generatedAt"].startswith("20"), "ISO generatedAt expected in admin detail"
    req = next((l["requestText"] for l in logs if l["step"] == "report"), "") or ""
    resp = next((l["responseText"] for l in logs if l["step"] == "report"), "") or ""
    print("LOG PREVIEWS", "requestChars", len(req), "responseChars", len(resp), "| prompt starts:", req[:48].replace("\n", " "))

    dash = admin.api("GET", "/api/mbti/admin/dashboard")
    print("DASH STATS", json.dumps({k: dash["stats"][k] for k in ("totalSessions", "liveCalls", "failedCalls", "promptTokens", "completionTokens", "totalTokens", "totalCost", "aiModeSessions")}, ensure_ascii=False))
    print("USAGE BY USER", json.dumps(dash["aiUsageByUser"], ensure_ascii=False))
    assert dash["stats"]["liveCalls"] > 0 and dash["stats"]["totalTokens"] > 0

    # ---- 2) Standard mode: local questions + live AI report enhancement ----
    print("\n== STANDARD · LIVE REPORT ENHANCEMENT ==")
    pid2 = t.start_session(admin, "standard")
    url2 = answer_all(admin, pid2, "standard-live")
    rep2 = t.fetch_report(admin, url2)["report"]
    print("ENGINE", rep2["engine"], "|", rep2["engineLabel"], "| headline:", rep2["headline"])
    assert rep2["engine"] == "deepseek" and rep2["headline"] == "在六重镜像里，你是自己的星图"
    det2 = admin.api("GET", f"/api/mbti/admin/session/{pid2}")
    print("STANDARD AI LOG STEPS", [(l["step"], l["provider"], l["success"]) for l in det2["aiLogs"]])
    assert any(l["step"] == "report" and l["provider"] == "deepseek" for l in det2["aiLogs"])

    # ---- 3) Upstream failure → local fallback, failure logged ----
    print("\n== FAILURE FALLBACK ==")
    FLAG.write_text("fail", encoding="utf-8")
    try:
        pid3 = t.start_session(admin, "ai", 5)
        url3 = answer_all(admin, pid3, "ai-fallback", max_questions=8)
        r3 = t.fetch_report(admin, url3)
        rep3 = r3["report"]
        print("FALLBACK ENGINE", rep3["engine"], "|", rep3["engineLabel"], "| chapters from local:", rep3["chapters"][0]["title"])
        det3 = admin.api("GET", f"/api/mbti/admin/session/{pid3}")
        logs3 = det3["aiLogs"]
        print("FALLBACK LOGS", [(l["step"], l["provider"], l["success"], l["error"][:40] if l["error"] else "") for l in logs3])
        assert any(not l["success"] for l in logs3), "failure should be logged"
        assert rep3["engine"] == "local", "fallback should keep local engine"
    finally:
        if FLAG.exists():
            FLAG.unlink()
    print("\nLIVE AI VERIFICATION PASSED")


if __name__ == "__main__":
    main()
