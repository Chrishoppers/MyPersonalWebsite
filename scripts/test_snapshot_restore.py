#!/usr/bin/env python3
"""Verify the isolated Torus snapshot test instance on :5097.

Phase A: login demo, complete a standard assessment (realistic 1.3s pace), print admin view.
Then the caller stops the app, deletes the local test DB, restarts it, and runs Phase B.
"""
import json
import sys
import urllib.request

sys.path.insert(0, r"C:\Users\CSH\Desktop\1\scripts")
import test_mbti_e2e as e2e

e2e.BASE = "http://127.0.0.1:5097"


def mock_stats():
    with urllib.request.urlopen("http://127.0.0.1:5101/stats", timeout=5) as r:
        return json.loads(r.read().decode("utf-8"))


def admin_view():
    admin = e2e.Client("admin")
    admin.login("admin", "admin123456")
    d = admin.api("GET", "/api/mbti/admin/dashboard")
    sessions = admin.api("GET", "/api/mbti/admin/sessions?page=1&pageSize=20")
    print("ADMIN stats:", json.dumps(d["stats"], ensure_ascii=False))
    print("ADMIN users:", [(u["username"], u.get("completedSessions"), u.get("used"), u.get("aiUnlockCount")) for u in d["users"]])
    print("ADMIN sessions total:", sessions["total"], [
        (s["username"], s["mode"], s["status"], s.get("mbtiType"), s.get("title")) for s in sessions["items"]
    ])
    return sessions


def phase_a():
    print("PHASE_A")
    demo = e2e.Client("demo")
    demo.login("demo", "demo123456")
    pid = e2e.start_session(demo, "standard")
    report_url = e2e.answer_loop(demo, pid, [4, 5, 4, 3, 5, 4, 2, 4, 5, 3, 4, 4], 1.3, "snapshot-standard")
    print("PID", pid, "REPORT_URL", report_url)
    rep = e2e.fetch_report(demo, report_url)
    ov = demo.api("GET", "/api/mbti/overview")
    print("DEMO latest:", json.dumps(ov.get("latestReport"), ensure_ascii=False)[:400])
    admin_view()
    st = mock_stats()
    print("MOCK after phase A:", json.dumps({k: st.get(k) for k in ("requests", "failures", "chunkRows", "chunkChars", "meta", "lastError")}, ensure_ascii=False))
    with open(r"C:\Users\CSH\Desktop\1\scripts\snapshot-test-state.json", "w", encoding="utf-8") as f:
        json.dump({"pid": pid, "reportUrl": report_url, "type": rep["report"]["mbti"]["type"]}, f, ensure_ascii=False)


def phase_b():
    print("PHASE_B_AFTER_RESTORE")
    st = mock_stats()
    print("MOCK at restore:", json.dumps({k: st.get(k) for k in ("requests", "failures", "chunkRows", "chunkChars", "meta", "lastError")}, ensure_ascii=False))
    sessions = admin_view()
    if sessions["total"] == 0:
        raise SystemExit("RESTORE_FAILED: admin sees no sessions after restart")
    admin = e2e.Client("admin")
    admin.login("admin", "admin123456")
    pid = sessions["items"][0]["publicId"]
    det = admin.api("GET", f"/api/mbti/admin/session/{pid}")
    print("DETAIL:", det["session"]["username"], det["session"]["mode"], "answers=", len(det["answers"]), "report=", bool(det.get("report")), "title=", det["session"].get("title"))
    if len(det["answers"]) < 40 or not det.get("report"):
        raise SystemExit("RESTORE_INCOMPLETE")
    print("RESTORE_OK", pid, len(det["answers"]))


if __name__ == "__main__":
    phase = sys.argv[1] if len(sys.argv) > 1 else "a"
    (phase_a if phase == "a" else phase_b)()
