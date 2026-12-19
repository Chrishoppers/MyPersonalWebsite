#!/usr/bin/env python3
"""Focused test for the extended AI report timeout.

Run against an isolated instance + delayed mock server, e.g.:

  MOCK_AI_REPORT_DELAY=12 python scripts/mock_ai_server.py 5098
  DEEPSEEK_API_KEY=test-key DeepSeek__ApiUrl=http://127.0.0.1:5098/v1/chat/completions \
    Mbti__DatabasePath=App_Data/mbti-timeout-test.db Mbti__AiTimeoutSeconds=10 \
    ASPNETCORE_URLS=http://127.0.0.1:5093 dotnet run --no-build

The report timeout should default to 2x the base question timeout (20s here),
so a 12s report call must succeed as a live (deepseek) report. With an explicit
Mbti__AiReportTimeoutSeconds=10 the same 12s call should time out and cleanly
fall back to the local engine with a clear timeout log.
"""
import argparse
import sys
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import test_mbti_e2e as t  # noqa: E402

ATTENTION = [
    ("读到这句话时", 5), ("从未见过任何一朵云", 1), ("填写这份测评时", 5),
    ("倒立", 1), ("直到今天", 1), ("我此刻正用眼睛", 5), ("选择第二个选项", 2),
    ("选中最中间", 3), ("思来想去", 4), ("若要按题面要求", 5), ("反着来", 1),
    ("太阳每天都是从西边", 1), ("水烧到三十度", 1), ("读到了这道题", 5),
    ("用耳朵看见", 1), ("正看着屏幕上的文字", 5),
]


def value_for(question, index):
    text = question.get("text", "")
    for needle, value in ATTENTION:
        if needle in text:
            return value
    pattern = [4, 5, 4, 3, 5, 4, 2, 4, 3, 5, 4, 2, 5, 4, 3, 5]
    return pattern[index % len(pattern)]


def answer_all(client, public_id):
    state = client.api("GET", f"/api/mbti/sessions/{public_id}/state")
    if state.get("done"):
        return state.get("reportUrl")
    q = state["question"]
    n = 0
    while True:
        n += 1
        time.sleep(0.8)  # realistic pace: keeps the integrity guard happy
        r = client.api("POST", f"/api/mbti/sessions/{public_id}/answer", {
            "questionId": q["id"], "value": value_for(q, n), "clientMs": 800,
        })
        if r.get("done"):
            print(f"  session done after {n} answers -> {r.get('reportSummary')}")
            return r.get("reportUrl"), n
        q = r["question"]
        if n % 10 == 0:
            print(f"  progress {r['progress']['answered']}/{r['progress']['planned']}")
        if n > 80:
            raise RuntimeError("too many questions")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--base", default="http://127.0.0.1:5093")
    ap.add_argument("--expect-report-live", choices=["true", "false"], default="")
    ap.add_argument("--config-only", action="store_true", help="only assert reported timeout configuration")
    ap.add_argument("--timeout", type=int, required=True)
    ap.add_argument("--report-timeout", type=int, required=True)
    ap.add_argument("--min-report-latency-ms", type=int, default=0)
    ap.add_argument("--expect-error", default="")
    args = ap.parse_args()
    t.BASE = args.base
    client = t.Client("admin")
    client.login("admin", "admin123456")

    dash = client.api("GET", "/api/mbti/admin/dashboard")
    ai = dash.get("ai") or {}
    print("AI TIMEOUTS", {"timeoutSeconds": ai.get("timeoutSeconds"), "reportTimeoutSeconds": ai.get("reportTimeoutSeconds")})
    assert ai.get("timeoutSeconds") == args.timeout, f"expected timeoutSeconds={args.timeout}, got {ai.get('timeoutSeconds')}"
    assert ai.get("reportTimeoutSeconds") == args.report_timeout, f"expected reportTimeoutSeconds={args.report_timeout}, got {ai.get('reportTimeoutSeconds')}"
    if args.config_only:
        print("PASS config-only", {"timeoutSeconds": args.timeout, "reportTimeoutSeconds": args.report_timeout})
        return
    if not args.expect_report_live:
        raise SystemExit("--expect-report-live is required unless --config-only is used")

    public_id = t.start_session(client, "ai", 5)
    report_url, n = answer_all(client, public_id)
    if not report_url:
        raise RuntimeError("session did not finish with a report")
    rep = t.fetch_report(client, report_url)["report"]
    engine = rep.get("engine")
    print("REPORT", {"engine": engine, "engineLabel": rep.get("engineLabel"), "headline": rep.get("headline"), "title": rep["mbti"]["title"]})
    expect_live = args.expect_report_live == "true"

    detail = client.api("GET", f"/api/mbti/admin/session/{public_id}")
    logs = [l for l in detail.get("aiLogs", []) if l.get("step") == "report"]
    print("REPORT LOGS", [{"success": l.get("success"), "latencyMs": l.get("latencyMs"), "error": l.get("error")} for l in logs])
    assert logs, "expected a report AI log"
    log = logs[-1]
    if expect_live:
        assert log.get("success") is True, f"report call should succeed: {log}"
        assert "深度共创" in (rep.get("engineLabel") or ""), f"expected live-enhanced label, got {rep.get('engineLabel')!r}"
        assert (log.get("latencyMs") or 0) >= args.min_report_latency_ms, f"report latency below expected: {log.get('latencyMs')} < {args.min_report_latency_ms}"
    else:
        assert log.get("success") is False, f"report call should fail: {log}"
        assert "心象推演解读" in (rep.get("engineLabel") or ""), f"expected local report label, got {rep.get('engineLabel')!r}"
        assert rep.get("headline") != "在六重镜像里，你是自己的星图", "mock headline must not be merged after timeout"
        if args.expect_error:
            assert args.expect_error in (log.get("error") or ""), f"error text mismatch: {log.get('error')!r}"
    print("PASS", {"answers": n, "engine": engine, "reportLive": expect_live})


if __name__ == "__main__":
    main()
