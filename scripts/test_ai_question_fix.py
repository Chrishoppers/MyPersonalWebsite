#!/usr/bin/env python3
"""Regression test: DeepSeek V4 question/followup calls must not exhaust max_tokens.

Before the fix the AI question/followup request used max_tokens=320 and left
DeepSeek V4's thinking mode enabled (thinking tokens count toward max_tokens).
Every call consumed ~312-323 completion tokens, returned empty/truncated
content, failed question validation and silently fell back to the local bank
(observed in production: 40 failed question/followup calls, only the report
call with max_tokens=3000 succeeded).

This test runs against an isolated instance + local mock and asserts:
  * every generated question/followup AI log is successful;
  * question/followup requests send thinking.type = "disabled" and max_tokens >= 800;
  * report requests keep thinking enabled and use max_tokens >= 3000;
  * the report enhancement log is still successful.

Run:
  python scripts/test_ai_question_fix.py --base http://127.0.0.1:5094
"""
import argparse
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent
sys.path.insert(0, str(ROOT))
import test_mbti_e2e as t  # noqa: E402
from test_ai_report_timeout import answer_all  # noqa: E402

MOCK_LOG = ROOT / "mock_ai_calls.log"


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--base", default="http://127.0.0.1:5094")
    ap.add_argument("--minutes", type=int, default=5)
    ap.add_argument("--mock-log", default=str(MOCK_LOG))
    args = ap.parse_args()
    t.BASE = args.base
    mock_log = Path(args.mock_log)

    client = t.Client("admin")
    client.login("admin", "admin123456")
    before = mock_log.stat().st_size if mock_log.exists() else 0
    public_id = t.start_session(client, "ai", args.minutes)
    report_url, answers = answer_all(client, public_id)
    if not report_url:
        raise RuntimeError("session did not finish with a report")

    detail = client.api("GET", f"/api/mbti/admin/session/{public_id}")
    logs = detail.get("aiLogs", [])
    qlogs = [l for l in logs if l.get("step") in ("question", "followup")]
    rlogs = [l for l in logs if l.get("step") == "report"]
    failed = [{"step": l.get("step"), "error": l.get("error"), "tokens": l.get("totalTokens")} for l in qlogs if not l.get("success")]
    summary = {
        "answers": answers,
        "questionLogs": len(qlogs),
        "questionFailures": len(failed),
        "questionSteps": {s: sum(1 for l in qlogs if l.get("step") == s) for s in ("question", "followup")},
        "reportLogs": len(rlogs),
        "reportSuccess": [l.get("success") for l in rlogs],
    }
    print("AI QUESTION LOGS", json.dumps(summary, ensure_ascii=False))
    if failed:
        print("FAILURES", json.dumps(failed[:8], ensure_ascii=False))
        raise AssertionError("some question/followup AI calls failed")

    assert len(qlogs) >= 20, f"expected many AI question/followup logs, got {len(qlogs)}"
    assert all(l.get("success") is True for l in qlogs), "every question/followup log must succeed"
    assert all(not l.get("error") for l in qlogs), "successful logs should not carry an error"
    assert rlogs and all(l.get("success") is True for l in rlogs), "report enhancement log should succeed"

    # ---- inspect the actual HTTP payloads received by the mock ----
    raw = mock_log.read_bytes()[before:] if mock_log.exists() else b""
    calls = [json.loads(line) for line in raw.decode("utf-8").splitlines() if line.strip()]
    qcalls = [c for c in calls if c.get("kind") in ("question", "followup")]
    rcalls = [c for c in calls if c.get("kind") == "report"]
    print("MOCK CALLS", json.dumps({
        "questionCalls": len(qcalls),
        "followupCalls": sum(1 for c in qcalls if c.get("kind") == "followup"),
        "reportCalls": len(rcalls),
        "questionSample": qcalls[0] if qcalls else None,
        "reportSample": rcalls[0] if rcalls else None,
    }, ensure_ascii=False))
    assert qcalls, "mock should have received question/followup calls"
    assert all(c.get("thinking") == "disabled" for c in qcalls), "question/followup must send thinking.type=disabled"
    assert all((c.get("maxTokens") or 0) >= 800 for c in qcalls), f"question max_tokens should be >=800: {[c.get('maxTokens') for c in qcalls]}"
    assert all(c.get("responseFormat") == "json_object" for c in qcalls)
    assert rcalls and all(c.get("thinking") != "disabled" for c in rcalls), "report should keep thinking enabled"
    assert all((c.get("maxTokens") or 0) >= 3000 for c in rcalls), "report max_tokens should stay >=3000"
    assert len(qcalls) == len(qlogs), f"every AI question call should have a log: calls={len(qcalls)} logs={len(qlogs)}"

    rep = t.fetch_report(client, report_url)["report"]
    print("PASS", json.dumps({
        "publicId": public_id,
        "engine": rep.get("engine"),
        "engineLabel": rep.get("engineLabel"),
        "headline": rep.get("headline"),
        "title": rep["mbti"]["title"],
        "questionLogs": len(qlogs),
        "failedQuestionCalls": len(failed),
    }, ensure_ascii=False))


if __name__ == "__main__":
    main()
