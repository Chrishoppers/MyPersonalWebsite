#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""EIDOLON 1-hour timeout withdrawal E2E (API + DB + background sweep).

Runs against the local Development server on http://127.0.0.1:5088.
Uses the two seeded demo accounts (demo / admin) and tester / demo123456.
All temporary sessions created here are hard-deleted at the end.
"""
import json
import sqlite3
import sys
import time
import html as html_lib
from datetime import datetime, timedelta, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "scripts"))
import test_mbti_e2e as e2e

BASE = "http://127.0.0.1:5088"
e2e.BASE = BASE
DB = str(ROOT / "App_Data" / "mbti.db")
created = []

def db():
    c = sqlite3.connect(DB, timeout=15)
    c.row_factory = sqlite3.Row
    return c

def row(public_id):
    with db() as c:
        r = c.execute("SELECT * FROM MbtiSessions WHERE PublicId=?", (public_id,)).fetchone()
        return dict(r) if r else None

def base_row(user_id):
    with db() as c:
        r = c.execute("SELECT * FROM MbtiSessions WHERE UserId=? AND Mode='standard' AND Status='completed' AND AiUnlockExpiresAt IS NOT NULL ORDER BY Id DESC LIMIT 1", (user_id,)).fetchone()
        return dict(r) if r else None

def backdate(public_id, minutes=61):
    t = (datetime.now(timezone.utc).replace(tzinfo=None) - timedelta(minutes=minutes)).strftime("%Y-%m-%d %H:%M:%S.%f")
    with db() as c:
        c.execute("UPDATE MbtiSessions SET StartedAtUtc=? WHERE PublicId=?", (t, public_id))
    return t

def cleanup(client, public_ids):
    with db() as c:
        for pid in public_ids:
            n = c.execute("DELETE FROM MbtiSessions WHERE PublicId=?", (pid,)).rowcount
            c.execute("DELETE FROM MbtiAnswers WHERE SessionId IN (SELECT Id FROM MbtiSessions WHERE PublicId=?)", (pid,))
            c.execute("DELETE FROM MbtiAiLogs WHERE SessionId IN (SELECT Id FROM MbtiSessions WHERE PublicId=?)", (pid,))
            # no FK cascade in this standalone SQLite schema: delete dependent rows first
            # re-run order safely after session row deletion is too late; find ids before deleting

def hard_delete(client, public_id):
    # find id + dependent rows, then use the admin API (which cleans children by model)
    try:
        r = client.api("DELETE", f"/api/mbti/admin/session/{public_id}")
        return r
    except Exception as e:
        print("  !! hard delete failed", public_id, e)
        return None

def quota_summary(ov):
    q = ov.get("quota") or {}
    return {k: q.get(k) for k in ("limit", "used", "remaining", "canStartBase", "canUseAi", "starKeyAvailable", "aiUnlockAvailable", "aiUnlocks", "message") if k in q}

def start(c, mode, minutes=None):
    payload = {"mode": mode, "consent": True}
    if minutes is not None:
        payload["targetMinutes"] = minutes
    r = c.api("POST", "/api/mbti/sessions", payload)
    assert r.get("success"), r
    pid = r["publicId"]
    created.append(pid)
    return pid, r

def login(name, pw):
    c = e2e.Client(name)
    ov = c.login(name, pw, "/")
    return c, ov

def main():
    failures = []
    def check(cond, msg):
        print(("  PASS " if cond else "  FAIL ") + msg)
        if not cond:
            failures.append(msg)

    demo, demo_ov = login("demo", "demo123456")
    admin, admin_ov = login("admin", "admin123456")
    print("demo quota before:", quota_summary(demo_ov), "active:", bool(demo_ov.get("activeSession")))
    assert not demo_ov.get("activeSession"), "demo has an active session; stop and inspect before running"
    assert (demo_ov.get("quota") or {}).get("remaining", 1) >= 1, demo_ov.get("quota")

    # A. /Mbti/Test controller guard -> redirect to Index with notice, DB withdrawn, quota released
    print("\n[A] Test controller guard + TempData notice")
    pid_a, _ = start(demo, "standard")
    st = demo.api("GET", f"/api/mbti/sessions/{pid_a}/state")
    assert st.get("question") and not st.get("done")
    assert row(pid_a)["IsVoided"] == 0
    backdate(pid_a)
    status, html, _ = demo.request("GET", f"/Mbti/Test/{pid_a}", raw=True)
    r = row(pid_a)
    plain = html_lib.unescape(html)
    check(status == 200 and "e-notice" in html and "超过 1 小时未完成" in plain, f"GET /Mbti/Test/{{old}} redirects to Index notice (http={status}, notice={('超过 1 小时未完成' in plain)})")
    check(r["Status"] == "in_progress" and r["IsVoided"] == 1 and r["VoidSource"] == "timeout" and r["VoidedAtUtc"], f"DB status={r['Status']} isVoided={r['IsVoided']} voidSource={r['VoidSource']} voidedAt={r['VoidedAtUtc']}")
    ov = demo.api("GET", "/api/mbti/overview")
    check((ov.get("quota") or {}).get("used") == 0 and not ov.get("activeSession"), "demo quota released after Test guard withdrawal")

    # B. state endpoint guard
    print("\n[B] state endpoint guard")
    pid_b, _ = start(demo, "standard")
    st = demo.api("GET", f"/api/mbti/sessions/{pid_b}/state")
    assert st.get("question")
    backdate(pid_b)
    res = demo.api("GET", f"/api/mbti/sessions/{pid_b}/state")
    print("  state ->", json.dumps({k: res.get(k) for k in ("success", "withdrawn", "withdrawnReason", "redirectUrl", "autoWithdrawn", "done", "terminated")}, ensure_ascii=False))
    check(res.get("withdrawn") is True and res.get("redirectUrl") == "/Mbti?withdrawn=timeout", "state returns withdrawn + redirectUrl")
    check(row(pid_b)["IsVoided"] == 1 and row(pid_b)["VoidSource"] == "timeout", "state guard withdrew session E2E")
    ov = demo.api("GET", "/api/mbti/overview")
    check((ov.get("quota") or {}).get("used") == 0, "quota released after state guard")

    # C. answer endpoint guard (question fetched before backdating)
    print("\n[C] answer endpoint guard")
    pid_c, _ = start(demo, "standard")
    st = demo.api("GET", f"/api/mbti/sessions/{pid_c}/state")
    q = st.get("question"); assert q
    backdate(pid_c)
    res = demo.api("POST", f"/api/mbti/sessions/{pid_c}/answer", {"questionId": q["id"], "value": 3, "clientMs": 1200})
    print("  answer ->", json.dumps({k: res.get(k) for k in ("success", "withdrawn", "withdrawnReason", "redirectUrl", "done")}, ensure_ascii=False))
    check(res.get("withdrawn") is True and res.get("redirectUrl") == "/Mbti?withdrawn=timeout", "answer returns withdrawn")
    check(row(pid_c)["IsVoided"] == 1 and row(pid_c)["VoidSource"] == "timeout", "answer guard withdrew session")
    ans = None
    with db() as c:
        ans = c.execute("SELECT COUNT(*) FROM MbtiAnswers WHERE SessionId=(SELECT Id FROM MbtiSessions WHERE PublicId=?)", (pid_c,)).fetchone()[0]
    check(ans == 0, f"no answer persisted for expired session (answers={ans})")

    # D. finish endpoint guard
    print("\n[D] finishEarly endpoint guard")
    pid_d, _ = start(demo, "standard")
    backdate(pid_d)
    res = demo.api("POST", f"/api/mbti/sessions/{pid_d}/finish", {})
    print("  finish ->", json.dumps({k: res.get(k) for k in ("success", "withdrawn", "withdrawnReason", "redirectUrl", "done")}, ensure_ascii=False))
    check(res.get("withdrawn") is True, "finish returns withdrawn")
    check(row(pid_d)["IsVoided"] == 1 and row(pid_d)["VoidSource"] == "timeout", "finish guard withdrew session")

    # E. background hosted sweep (no HTTP call during the wait)
    print("\n[E] background hosted sweep (no API access during wait)")
    pid_e, _ = start(demo, "standard")
    backdate(pid_e)
    t0 = time.time(); rdir = None
    for _ in range(55):
        r = row(pid_e)
        if r["IsVoided"] == 1:
            break
        time.sleep(1)
    took = round(time.time() - t0, 1)
    r = row(pid_e)
    check(r["IsVoided"] == 1 and r["VoidSource"] == "timeout", f"background sweep withdrew after {took}s (isVoided={r['IsVoided']}, source={r['VoidSource']})")
    ov = demo.api("GET", "/api/mbti/overview")
    check((ov.get("quota") or {}).get("used") == 0 and not ov.get("activeSession"), "overview shows released quota and no active session")

    # F. admin visibility of timeout records
    print("\n[F] admin list/detail visibility of timeout withdrawal")
    lst = admin.api("GET", "/api/mbti/admin/sessions?pageSize=50")
    items = lst.get("items") or lst.get("sessions") or []
    target = next((it for it in items if it.get("publicId") == pid_e), None)
    print("  list keys:", list(lst.keys())[:12], "item keys:", sorted(target.keys()) if target else None)
    if target:
        print("  list item void fields:", {k: target.get(k) for k in ("status", "isVoided", "voidSource", "voidedAt", "username", "mbtiType")})
        check(target.get("isVoided") is True and target.get("voidSource") == "timeout" and target.get("voidedAt"), "admin list exposes isVoided/voidSource/voidedAt")
    detail = admin.api("GET", f"/api/mbti/admin/session/{pid_e}")
    print("  detail keys:", list(detail.keys())[:16])
    s = detail.get("session") or detail
    check(bool(s.get("voidSource") == "timeout" and s.get("voidedAt")), f"admin detail has voidSource={s.get('voidSource')} voidedAt={s.get('voidedAt')}")
    # filtered API status=voided
    lst_v = admin.api("GET", "/api/mbti/admin/sessions?status=voided&pageSize=50")
    itv = lst_v.get("items") or lst_v.get("sessions") or []
    check(all(it.get("isVoided") for it in itv) and any(it.get("publicId") == pid_e for it in itv), "status=voided filter includes the timeout-withdrawn session")
    # dashboard counts
    dash = admin.api("GET", "/api/mbti/admin/dashboard")
    print("  dashboard summary:", json.dumps(dash.get("summary") or dash.get("stats") or {k: dash.get(k) for k in list(dash.keys())[:6]}, ensure_ascii=False)[:600])

    # G. admin restores a timeout-withdrawn in-progress session: should not instantly re-withdraw, clock restarted
    print("\n[G] admin restore timeout-withdrawn in-progress session")
    before = row(pid_e)["StartedAtUtc"]
    r = admin.api("POST", f"/api/mbti/admin/session/{pid_e}/void", {"voided": False})
    print("  restore ->", json.dumps(r, ensure_ascii=False))
    r_after = row(pid_e)
    check(r.get("success") is True and r_after["IsVoided"] == 0 and r_after["VoidSource"] is None and r_after["VoidedAtUtc"] is None, "restore clears void flags")
    check(r_after["Status"] == "in_progress" and r_after["StartedAtUtc"] != before, f"restore restarts clock (before={before} after={r_after['StartedAtUtc']})")
    st2 = demo.api("GET", f"/api/mbti/sessions/{pid_e}/state")
    check(st2.get("question") is not None and not st2.get("withdrawn"), "restored session remains accessible and is NOT re-withdrawn immediately")
    ov = demo.api("GET", "/api/mbti/overview")
    check((ov.get("quota") or {}).get("used") == 1, "restored in-progress session occupies quota again")
    # cleanup: delete restored test session
    d = hard_delete(admin, pid_e)
    print("  hard delete E:", json.dumps({k: d.get(k) for k in ("success", "message")} if isinstance(d, dict) else d, ensure_ascii=False))

    # H. AI timeout releases star key; admin restore re-consumes it
    print("\n[H] AI timeout: star key release / re-consume")
    tester, tester_ov = login("tester", "demo123456")
    print("tester quota before:", quota_summary(tester_ov))
    b0 = base_row(3)
    print("tester base before:", {k: b0.get(k) for k in ("Id", "AiUnlockUsedByPublicId", "AiUnlockExpiresAt")} if b0 else None)
    pid_ai, sr = start(tester, "ai", 5)
    print("  AI start:", json.dumps({k: sr.get(k) for k in ("success", "publicId", "mode", "targetMinutes", "questionCount", "message")}, ensure_ascii=False))
    b1 = base_row(3)
    check(b1 and b1.get("AiUnlockUsedByPublicId") == pid_ai, "AI start consumes star key for this session")
    st_ai = tester.api("GET", f"/api/mbti/sessions/{pid_ai}/state")
    check(st_ai.get("question") is not None, "AI session has first question")
    backdate(pid_ai)
    res = tester.api("GET", f"/api/mbti/sessions/{pid_ai}/state")
    print("  AI state after timeout ->", json.dumps({k: res.get(k) for k in ("withdrawn", "withdrawnReason", "redirectUrl", "done")}, ensure_ascii=False))
    b2 = base_row(3)
    check(res.get("withdrawn") is True and b2 and not b2.get("AiUnlockUsedByPublicId"), f"AI timeout releases star key (usedBy={b2.get('AiUnlockUsedByPublicId') if b2 else None})")
    ov2 = tester.api("GET", "/api/mbti/overview")
    print("  tester quota after timeout:", json.dumps(ov2.get("quota"), ensure_ascii=False)[:700])
    d_ai = admin.api("GET", f"/api/mbti/admin/session/{pid_ai}")
    s_ai = d_ai.get("session") or d_ai
    print("  AI detail:", json.dumps({k: s_ai.get(k) for k in ("mode", "status", "isVoided", "voidSource", "voidedAt")}, ensure_ascii=False))
    r = admin.api("POST", f"/api/mbti/admin/session/{pid_ai}/void", {"voided": False})
    print("  AI restore ->", json.dumps(r, ensure_ascii=False))
    b3 = base_row(3)
    check(r.get("success") is True and b3 and b3.get("AiUnlockUsedByPublicId") == pid_ai, "AI restore re-consumes the star key")
    st_ai2 = tester.api("GET", f"/api/mbti/sessions/{pid_ai}/state")
    check(st_ai2.get("question") is not None and not st_ai2.get("withdrawn"), "restored AI session remains accessible")
    # cleanup AI test session + restore tester's star key availability to pre-test state
    d2 = hard_delete(admin, pid_ai)
    print("  hard delete AI:", json.dumps({k: d2.get(k) for k in ("success", "message")} if isinstance(d2, dict) else d2, ensure_ascii=False))
    with db() as c:
        c.execute("UPDATE MbtiSessions SET AiUnlockUsedByPublicId=NULL, AiUnlockUsedAtUtc=NULL WHERE UserId=3 AND Mode='standard' AND Status='completed'")
    ov3 = tester.api("GET", "/api/mbti/overview")
    print("  tester quota after cleanup:", json.dumps(ov3.get("quota"), ensure_ascii=False)[:500])

    # I. index notice when arriving with withdrawn=timeout
    print("\n[I] Index notice")
    status, html, _ = demo.request("GET", "/Mbti?withdrawn=timeout", raw=True)
    check(status == 200 and "e-notice" in html and "超过 1 小时未完成" in html_lib.unescape(html), "Index?withdrawn=timeout renders timeout notice")

    # cleanup A-D (still voided in_progress)
    for pid in (pid_a, pid_b, pid_c, pid_d):
        hard_delete(admin, pid)
    # verify final state
    with db() as c:
        left = c.execute("SELECT COUNT(*) FROM MbtiSessions WHERE PublicId IN (?,?,?,?,?,?)", (pid_a, pid_b, pid_c, pid_d, pid_e, pid_ai)).fetchone()[0]
        total = c.execute("SELECT COUNT(*) FROM MbtiSessions").fetchone()[0]
        voided = c.execute("SELECT COUNT(*) FROM MbtiSessions WHERE IsVoided=1").fetchone()[0]
    ov = demo.api("GET", "/api/mbti/overview")
    print("\nFINAL:", json.dumps({"left_test_sessions": left, "total_sessions": total, "voided_sessions": voided, "demo_quota": ov.get("quota"), "active": bool(ov.get("activeSession"))}, ensure_ascii=False)[:900])
    if left or total != 5:
        failures.append("cleanup incomplete")
    print("\nRESULT:", "ALL PASS" if not failures else f"{len(failures)} FAILURE(S): {failures}")

if __name__ == "__main__":
    main()
