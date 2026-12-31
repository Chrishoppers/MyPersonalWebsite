import json, sqlite3, sys, time
from pathlib import Path
ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "scripts"))
import test_mbti_e2e as e2e
e2e.BASE = "http://127.0.0.1:5096"
DB = ROOT / "App_Data" / "mbti-prefetch-live.db"
admin = e2e.Client("admin-ai30-fulllive")
admin.login("admin", "admin123456")
r = admin.api("POST", "/api/mbti/sessions", {"mode": "ai", "consent": True, "targetMinutes": 30})
assert r.get("success"), r
pid = r["publicId"]
print("created", pid)
st = admin.api("GET", f"/api/mbti/sessions/{pid}/state")
print("initial progress", {k: st["progress"].get(k) for k in ("answered", "planned", "percent", "minEarlyFinish", "canEarlyFinish")})
t0 = time.time()
PAT = [5, 4, 3, 2, 1, 5, 4, 3, 2, 1, 4, 5, 2, 3, 1]
report_url = e2e.answer_loop(admin, pid, PAT, 0.0, "ai30-live")
print("elapsed", round(time.time() - t0, 1), "report_url", report_url)
rep = e2e.fetch_report(admin, report_url)
report = rep.get("report") or rep
print("report meta", json.dumps({
    "engine": report.get("engine"), "headline": (report.get("headline") or "")[:30],
    "type": (report.get("mbti") or {}).get("type"), "title": (report.get("mbti") or {}).get("title"),
    "chapters": len(report.get("chapters") or []),
    "keys": sorted([k for k in report.keys() if k in ("bigFive","disc","enneagram","holland","attachment","systems","followUpNotes")]),
}, ensure_ascii=False))
con = sqlite3.connect(DB); con.row_factory = sqlite3.Row
sid = con.execute("select Id from MbtiSessions where PublicId=?", (pid,)).fetchone()[0]
sess = dict(con.execute("select Status, CoreAnswered, CoreTarget, FollowUpAnswered, FollowUpTarget, AiCalls, PromptTokens, CompletionTokens, EstimatedCost, PrefetchedQuestionsJson from MbtiSessions where Id=?", (sid,)).fetchone())
ans = con.execute("select count(*) n, sum(IsAttention) att, sum(IsFollowUp) fu, count(distinct Prompt) distinct_p from MbtiAnswers where SessionId=?", (sid,)).fetchone()
logs = [dict(x) for x in con.execute("select Step, count(*) n, sum(Success) ok, sum(PromptTokens) pt, sum(CompletionTokens) ct from MbtiAiLogs where SessionId=? group by Step", (sid,)).fetchall()]
print("db session", json.dumps({k: (v[:40] if isinstance(v, str) else v) for k, v in sess.items()}, ensure_ascii=False))
print("answers", dict(ans), "logs", logs)
print("delete", admin.request("DELETE", f"/api/mbti/admin/session/{pid}")[0])
# start counts for 40/50 minute modes
for mins, exp, early in ((40, 60, 20), (50, 76, 26)):
    rr = admin.api("POST", "/api/mbti/sessions", {"mode": "ai", "consent": True, "targetMinutes": mins})
    assert rr.get("success"), rr
    p2 = rr["publicId"]
    s2 = admin.api("GET", f"/api/mbti/sessions/{p2}/state")
    print("mode", mins, {k: s2["progress"].get(k) for k in ("planned", "minEarlyFinish", "canEarlyFinish")}, "expect", exp, early)
    print("delete", admin.request("DELETE", f"/api/mbti/admin/session/{p2}")[0])
