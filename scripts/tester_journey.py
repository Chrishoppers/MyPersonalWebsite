#!/usr/bin/env python3
"""Complete one paced standard assessment as the local `tester` account.

Used to verify that the admin console can see other users' assessment data.
"""
import sys
import time
from pathlib import Path

if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8")

sys.path.insert(0, str(Path(__file__).resolve().parent))
from test_mbti_e2e import Client, start_session, fetch_report, summary  # noqa: E402

PATTERN = [4, 5, 4, 3, 5, 4, 2, 4, 5, 3, 4, 4, 5, 4, 3, 5, 4, 4, 2, 5, 3, 4, 4, 5]
DELAY = 1.55


def main():
    tester = Client("tester")
    ov = tester.login("tester", "demo123456")
    summary(ov)
    pid = ov.get("activeSession", {}).get("publicId") if ov.get("activeSession") else None
    if pid:
        print("RESUME", pid)
    else:
        pid = start_session(tester, "standard")
        print("STARTED", pid)
    state = tester.api("GET", f"/api/mbti/sessions/{pid}/state")
    if state.get("done"):
        print("ALREADY_DONE", state.get("reportUrl"))
        return
    q = state["question"]
    n = 0
    while True:
        n += 1
        value = PATTERN[(n - 1) % len(PATTERN)]
        time.sleep(DELAY)
        r = tester.api("POST", f"/api/mbti/sessions/{pid}/answer", {
            "questionId": q["id"], "value": value, "clientMs": int(DELAY * 1000),
        })
        if r.get("done"):
            print("DONE", n, r.get("reportUrl"), r.get("reportSummary"))
            fetch_report(tester, r.get("reportUrl"))
            break
        if r.get("terminated") or (r.get("state") or {}).get("status") == "terminated":
            print("TERMINATED", n, r)
            break
        q = r.get("question")
        if not q:
            print("NO_QUESTION", r)
            break
        if n % 8 == 0:
            print("PROGRESS", n, r.get("progress"))
    ov2 = tester.api("GET", "/api/mbti/overview")
    summary(ov2)


if __name__ == "__main__":
    main()
