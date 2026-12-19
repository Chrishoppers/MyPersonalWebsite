#!/usr/bin/env python3
"""Pace the demo user's active assessment and then complete a 10-minute AI journey.

Used after manual UI QA to leave the workspace with high-quality sample reports.
"""
import json
import sys
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from test_mbti_e2e import Client, fetch_report, start_session, summary  # noqa: E402

PATTERN = [4, 5, 4, 3, 5, 4, 2, 4, 5, 3, 4, 4, 5, 4, 3, 5, 4, 4, 2, 5, 3, 4, 4, 5, 2, 4, 5, 3, 4, 4, 5, 3]


def attention_value(text):
    if "从未见过任何一朵云" in text or "倒立" in text:
        return 1
    if "认真阅读每一道题" in text or "已经读完了这道题" in text:
        return 5
    return None


def paced_answer_loop(c, public_id, label, delay=1.32):
    pattern = list(PATTERN)
    state = c.api("GET", f"/api/mbti/sessions/{public_id}/state")
    if state.get("done"):
        return state.get("reportUrl")
    q = state["question"]
    n = 0
    skipped = 0
    while True:
        n += 1
        value = pattern[(n - 1) % len(pattern)]
        att = attention_value(q["text"])
        if att is not None:
            value = att
            skipped += 1
        # adaptive: near the end, keep values varied; no other change
        time.sleep(delay)
        r = c.api("POST", f"/api/mbti/sessions/{public_id}/answer", {
            "questionId": q["id"], "value": value, "clientMs": int(delay * 1000),
        })
        if r.get("done"):
            print(f"  [{label}] answered {n} (attention checks matched: {skipped}) -> done: {r.get('reportSummary')}")
            return r.get("reportUrl")
        q = r["question"]
        if n % 8 == 0:
            p = r["progress"]
            print(f"  [{label}] {p['answered']}/{p['planned']} ({p['percent']}%) remaining={p.get('remainingSec')}s")


def main():
    demo = Client("demo")
    ov = demo.login("demo", "demo123456")
    summary(ov)
    pid = None
    if ov.get("activeSession"):
        pid = ov["activeSession"]["publicId"]
        print("Resuming active standard session:", pid)
        report_url = paced_answer_loop(demo, pid, "standard-resume")
    else:
        pid = start_session(demo, "standard")
        report_url = paced_answer_loop(demo, pid, "standard")
    r1 = fetch_report(demo, report_url)
    print("STANDARD_REPORT_ID", report_url.rstrip("/").split("/")[-1])
    ov = demo.api("GET", "/api/mbti/overview")
    summary(ov)
    print("UNLOCK", json.dumps(ov.get("unlock"), ensure_ascii=False))
    if not (ov.get("unlock") or {}).get("available"):
        print("No AI unlock available; stopping.")
        return
    ai_pid = start_session(demo, "ai", 10)
    ai_url = paced_answer_loop(demo, ai_pid, "ai-10min")
    r2 = fetch_report(demo, ai_url)
    print("AI_REPORT_ID", ai_url.rstrip("/").split("/")[-1])
    ov = demo.api("GET", "/api/mbti/overview")
    summary(ov)
    print("LATEST", json.dumps(ov.get("latestReport"), ensure_ascii=False))


if __name__ == "__main__":
    main()
