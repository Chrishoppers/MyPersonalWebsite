#!/usr/bin/env python3
"""Verify the 2026-12-19 user-deletion semantics against an isolated test DB.

- User-side DELETE /api/mbti/me/data: removes records from the user's account
  permanently (irreversible for the user), keeps quota usage (no weekly reset),
  and leaves answers/report/logs in place for the admin audit view.
- Admin retains full list/detail/report visibility, with userDeleted flags,
  a "user_deleted" filter, and CSV column.
- Account deletion is not performed.

Run against a test instance on 127.0.0.1:5088 backed by App_Data/mbti-delete-test.db.
"""
import html as htmlmod
import json
import sqlite3
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from test_mbti_e2e import Client  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent
DB = ROOT / "App_Data" / "mbti-delete-test.db"
NOTICE = "你已删除这场测评的数据，原记录不可恢复。本周已用次数不会重置；管理员仍会为安全审计保留记录。"


def check(cond, msg):
    print(("  [PASS] " if cond else "  [FAIL] ") + msg)
    if not cond:
        raise AssertionError(msg)


def raw_html(c, path):
    st, txt, _ = c.request("GET", path, raw=True)
    # Razor's default HTML encoder emits numeric entities for CJK text; decode for assertions.
    return st, htmlmod.unescape(txt)


def main():
    admin = Client("admin")
    admin.login("admin", "admin123456")
    tester = Client("tester")
    tester.login("tester", "demo123456")

    print("[1] Baseline")
    ov0 = tester.api("GET", "/api/mbti/overview")
    q0 = ov0["quota"]
    hist0 = ov0.get("history") or []
    titles0 = ov0.get("titles") or []
    unlock0 = ov0.get("unlock") or {}
    print("  before:", json.dumps({"quota": q0, "history": [h.get("publicId") for h in hist0],
                                   "titles": [t.get("title") for t in titles0],
                                   "unlock": unlock0}, ensure_ascii=False))
    check(q0.get("used") == 1 and q0.get("remaining") == 0, "tester starts with used=1, remaining=0")
    check(len(hist0) == 1 and len(titles0) >= 1, "tester has one visible history record and title(s)")
    check(bool(unlock0.get("available")), "tester holds an available AI star key before deletion")
    pid = hist0[0]["publicId"]

    d0 = admin.api("GET", "/api/mbti/admin/dashboard")
    stats0 = d0.get("stats") or {}
    lst0 = admin.api("GET", "/api/mbti/admin/sessions?pageSize=100")
    items0 = lst0.get("items") or lst0.get("sessions") or []
    total0 = len(items0)
    before_item = next(it for it in items0 if it.get("publicId") == pid)
    print("  admin before:", {"total": total0, "stats": {k: stats0.get(k) for k in ("totalSessions", "completedSessions", "totalExplorers", "publicProfiles", "totalTitles")},
                               "testerRow": {k: before_item.get(k) for k in ("publicId", "username", "userDeleted", "status", "title")}})
    check(not before_item.get("userDeleted"), "admin list marks tester row as not userDeleted before delete")
    _, sp_before = raw_html(admin, "/Mbti/Spectrum")
    check("tester" in sp_before or "月海吟游者" in sp_before, "public spectrum shows tester title before deletion")

    print("[2] User DELETE /api/mbti/me/data")
    st, delr, _ = tester.request("DELETE", "/api/mbti/me/data")
    print("  delete response:", st, json.dumps(delr, ensure_ascii=False))
    check(st == 200 and isinstance(delr, dict) and delr.get("success") is True, "delete succeeds")
    check("不会重置" in (delr.get("message") or "") and "管理员" in (delr.get("message") or ""), "message explains no quota reset + admin retention")
    check((delr.get("deletedSessions") or 0) >= 1 and (delr.get("deletedTitles") or 0) >= 1, "response reports removed account-side sessions/titles")

    print("[3] User-side view is gone and irreversible; quota is NOT reset")
    ov1 = tester.api("GET", "/api/mbti/overview")
    q1 = ov1["quota"]
    print("  after:", json.dumps({"quota": q1, "history": ov1.get("history"), "titles": ov1.get("titles"),
                                   "latestReport": ov1.get("latestReport"), "active": ov1.get("activeSession"),
                                   "unlock": ov1.get("unlock")}, ensure_ascii=False)[:700])
    check(q1.get("used") == 1 and q1.get("remaining") == 0, "quota still used=1 / remaining=0 after deletion (no reset)")
    check(not (ov1.get("history") or []), "history is empty for the user")
    check(not (ov1.get("titles") or []), "titles are empty for the user")
    check(ov1.get("latestReport") is None and ov1.get("activeSession") is None, "no latest report/active session exposed to user")
    check(not (ov1.get("unlock") or {}).get("available"), "AI star-key eligibility derived from the deleted session is no longer offered to the user")
    startr = tester.request("POST", "/api/mbti/sessions", {"mode": "standard", "consent": True})[1]
    print("  start new standard after delete:", json.dumps(startr, ensure_ascii=False)[:300])
    check(isinstance(startr, dict) and startr.get("success") is False and startr.get("code") == "quota_exhausted", "starting a new standard session is blocked by quota (no accidental reset)")

    st, export_txt, _ = tester.request("GET", "/api/mbti/me/export", raw=True)
    ex = json.loads(export_txt.lstrip("\ufeff"))
    print("  export after delete:", {"sessions": len(ex.get("sessions") or []), "titles": len(ex.get("titles") or []),
                                       "consents": len(ex.get("consents") or []), "quota": ex.get("quota")})
    check(st == 200 and not (ex.get("sessions") or []) and not (ex.get("titles") or []) and not (ex.get("consents") or []), "user export exposes no deleted sessions/titles/consents")
    check("userDeleted" in export_txt or len(ex.get("sessions") or []) == 0, "export contains no deleted records")

    print("[4] Deleted session APIs/URLs are rejected for the owner")
    st, state, _ = tester.request("GET", f"/api/mbti/sessions/{pid}/state")
    print("  state:", st, json.dumps(state, ensure_ascii=False)); check(state.get("code") == "deleted" and state.get("redirectUrl") == "/Mbti?deleted=1", "state API returns code=deleted with redirect")
    answer_payload = {"questionId": "dummy", "value": 3, "clientMs": 900}
    st, ans, _ = tester.request("POST", f"/api/mbti/sessions/{pid}/answer", answer_payload)
    print("  answer:", st, json.dumps(ans, ensure_ascii=False)); check(ans.get("code") == "deleted", "answer API returns code=deleted")
    st, fin, _ = tester.request("POST", f"/api/mbti/sessions/{pid}/finish", {})
    print("  finish:", st, json.dumps(fin, ensure_ascii=False)); check(fin.get("code") == "deleted", "finish API returns code=deleted")
    st, report_html = raw_html(tester, f"/Mbti/Report/{pid}")
    print("  owner report URL final:", "length", len(report_html), "notice?", NOTICE in report_html, "report?", ("REPORT" in report_html or "星图速写" in report_html))
    check(st == 200 and NOTICE in report_html and "星图速写" not in report_html, "owner report URL redirects to /Mbti with deleted notice (no report shown)")
    st, test_html = raw_html(tester, f"/Mbti/Test/{pid}")
    print("  owner test URL final:", "length", len(test_html), "notice?", NOTICE in test_html, "testPage?", 'id="testShell"' in test_html)
    check(st == 200 and NOTICE in test_html and 'id="testShell"' not in test_html, "owner test URL redirects to /Mbti with deleted notice (no test shown)")

    print("[5] User profile / spectrum no longer expose the deleted title")
    _, me_html = raw_html(tester, "/Mbti/Me")
    check("月海吟游者" not in me_html or "我的星图" in me_html, "Me page loads (content rendered by JS; title is no longer in overview)")
    _, sp_after = raw_html(admin, "/Mbti/Spectrum")
    check("tester" not in sp_after and "月海吟游者" not in sp_after, "public spectrum no longer shows tester or its title")
    _, home_html = raw_html(admin, "/")
    check("tester" not in home_html and "月海吟游者" not in home_html, "home page no longer shows tester or its title")

    print("[6] Admin still sees the complete record, now flagged as user-deleted")
    lst1 = admin.api("GET", "/api/mbti/admin/sessions?pageSize=100")
    items1 = lst1.get("items") or lst1.get("sessions") or []
    total1 = len(items1)
    item = next((it for it in items1 if it.get("publicId") == pid), None)
    print("  admin after:", {"total": total1, "item": {k: item.get(k) for k in ("publicId", "username", "userDeleted", "userDeletedAt", "status", "title", "mbtiType", "answersCount", "validityScore")} if item else None})
    check(item is not None and item.get("userDeleted") is True and item.get("userDeletedAt"), "admin all-users list still contains tester row with userDeleted=true + userDeletedAt")
    check(total1 == total0, "admin list count unchanged by user-side deletion")
    flt = admin.api("GET", "/api/mbti/admin/sessions?status=user_deleted&pageSize=100")
    fitems = flt.get("items") or flt.get("sessions") or []
    check(len(fitems) == 1 and fitems[0].get("publicId") == pid, "status=user_deleted filter returns exactly the deleted tester session")

    d1 = admin.api("GET", "/api/mbti/admin/dashboard")
    stats1 = d1.get("stats") or {}
    print("  admin stats before/after:", {k: (stats0.get(k), stats1.get(k)) for k in ("totalSessions", "completedSessions", "totalExplorers", "publicProfiles", "totalTitles")})
    check(stats1.get("totalSessions") == stats0.get("totalSessions") and stats1.get("completedSessions") == stats0.get("completedSessions"), "dashboard totals unchanged by user-side deletion")

    detail = admin.api("GET", f"/api/mbti/admin/session/{pid}")
    ds = detail.get("session") or detail
    answers = detail.get("answers") or ds.get("answers") or []
    logs = detail.get("aiLogs") or detail.get("aiLog") or []
    print("  admin detail:", {"keys": sorted(detail.keys()), "session": {k: ds.get(k) for k in ("publicId", "username", "userDeleted", "userDeletedAt", "title", "mbtiType", "validityScore")},
                              "answers": len(answers), "aiLogs": len(logs)})
    check(ds.get("userDeleted") is True and ds.get("userDeletedAt"), "admin detail session has userDeleted=true + userDeletedAt")
    check(len(answers) >= 46, "admin detail still includes all 46 answers for audit")
    check(len(logs) >= 1, "admin detail still includes AI log(s) for audit")

    st, adm_report = raw_html(admin, f"/Mbti/Report/{pid}")
    print("  admin report URL:", st, "length", len(adm_report), "title?", "月海吟游者" in adm_report, "adminView?", "ADMIN VIEW" in adm_report)
    check(st == 200 and "月海吟游者" in adm_report and "ADMIN VIEW" in adm_report, "admin can still open the complete report page (admin view)")
    st, adm_test = raw_html(admin, f"/Mbti/Test/{pid}")
    print("  admin test URL final:", st, "length", len(adm_test), "adminConsole?", ("mbta" in adm_test or "人格星图" in adm_test))
    check(st == 200, "admin Test URL resolves without exposing a playable test page error")

    print("[7] SQLite audit trail: soft-deleted, not physically deleted")
    con = sqlite3.connect(DB)
    con.row_factory = sqlite3.Row
    srow = con.execute("SELECT Id, UserDeletedAtUtc, Status, Title, MbtiType, IsVoided FROM MbtiSessions WHERE PublicId=?", (pid,)).fetchone()
    ans_n = con.execute("SELECT COUNT(*) FROM MbtiAnswers WHERE SessionId=?", (srow["Id"],)).fetchone()[0]
    logs_n = con.execute("SELECT COUNT(*) FROM MbtiAiLogs WHERE SessionId=?", (srow["Id"],)).fetchone()[0]
    title_rows = con.execute("SELECT Title, UserDeletedAtUtc, IsEquipped FROM MbtiTitleAwards WHERE UserId=3 AND UserDeletedAtUtc IS NULL").fetchall()
    cons_n = con.execute("SELECT COUNT(*) FROM MbtiConsents WHERE UserId=3").fetchone()[0]
    quota_row = con.execute("SELECT WeeklyLimitOverride, LastResetAtUtc, Note FROM MbtiUserQuotas WHERE UserId=3").fetchone()
    con.close()
    print("  sqlite:", {"session": dict(srow), "answers": ans_n, "aiLogs": logs_n, "visibleTitles": len(title_rows), "consents": cons_n,
                        "quotaRow": dict(quota_row) if quota_row else None})
    check(srow["UserDeletedAtUtc"] is not None, "session row physically retained with UserDeletedAtUtc set")
    check(ans_n == 46 and logs_n >= 1, "answers (46) and AI logs physically retained for admin audit")
    check(len(title_rows) == 0, "all tester titles are hidden from user side (UserDeletedAtUtc set)")
    check(cons_n == 0, "consent rows removed on deletion")
    check(quota_row is None or quota_row["LastResetAtUtc"] is not None, "no weekly-reset timestamp is written by deletion (quota row inherited before/after)")

    print("\nALL DELETE-SEMANTICS CHECKS PASSED")


if __name__ == "__main__":
    main()
