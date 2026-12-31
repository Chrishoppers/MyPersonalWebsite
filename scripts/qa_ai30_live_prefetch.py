import json, os, sqlite3, sys, time
from pathlib import Path
ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "scripts"))
import test_mbti_e2e as e2e
e2e.BASE = "http://127.0.0.1:5096"
DB = ROOT / "App_Data" / "mbti-prefetch-live.db"
admin = e2e.Client("admin-ai30-live")
admin.login("admin", "admin123456")
ov = admin.api("GET", "/api/mbti/overview")
print("durations", [(d["minutes"], d["questions"], d["minEarlyFinish"]) for d in ov["settings"]["aiDurations"]])
print("ai", json.dumps(ov.get("ai"), ensure_ascii=False)[:300])
r = admin.api("POST", "/api/mbti/sessions", {"mode": "ai", "consent": True, "targetMinutes": 30})
print("create", r.get("success"), r.get("publicId"))
pid = r.get("publicId")
con = sqlite3.connect(DB)
con.row_factory = sqlite3.Row
print("tables", [x[0] for x in con.execute("select name from sqlite_master where type='table' and name like 'Mbti%'")])
st = admin.api("GET", f"/api/mbti/sessions/{pid}/state")
print("initial q:", st["question"]["text"][:40], "id", st["question"]["id"][:8])

def dbstate():
    row = con.execute("select Id, AiCalls, PromptTokens, CompletionTokens, EstimatedCost, PrefetchedQuestionsJson, CoreAnswered, CurrentQuestionJson, AiLatencyMs from MbtiSessions where PublicId=?", (pid,)).fetchone()
    d = dict(row) if row else None
    if d:
        try:
            pre = json.loads(d.pop("PrefetchedQuestionsJson") or "[]")
        except Exception:
            pre = []
        return d, pre
    return None, []

# Poll prefetch up to 20s
for i in range(40):
    time.sleep(0.5)
    d, pre = dbstate()
    if len(pre) >= 3:
        break
print("after wait: secs", (i + 1) * 0.5, "db", json.dumps(d, ensure_ascii=False))
print("prefetch:", [(p.get("planIndex"), p.get("target"), p.get("prompt", "")[:26]) for p in pre])
print("ailogs:", [dict(x) for x in con.execute("select Id, Step, Model, Success, PromptTokens, CompletionTokens, LatencyMs, Substr(Error,1,30) Error from MbtiAiLogs where SessionId=(select Id from MbtiSessions where PublicId=?) order by Id", (pid,)).fetchall()])
# answer through prefetched questions
for n in range(1, 6):
    st = admin.api("GET", f"/api/mbti/sessions/{pid}/state")
    q = st["question"]
    t0 = time.time()
    rr = admin.api("POST", f"/api/mbti/sessions/{pid}/answer", {"questionId": q["id"], "value": [4, 2, 5, 1, 3, 4][n - 1], "clientMs": 900})
    dt = time.time() - t0
    nq = rr.get("question") or {}
    print(f"answer {n}: {dt*1000:.0f}ms -> next='{nq.get('text','')[:28]}' id={str(nq.get('id'))[:8]} done={rr.get('done')} aiCallsAfter={admin.api('GET', f'/api/mbti/sessions/{pid}/state')['progress']['answered']}")
    d, pre = dbstate()
    print("   db: aiCalls", d["AiCalls"], "tokens", d["PromptTokens"], d["CompletionTokens"], "pre", [(p.get("planIndex"), p.get("prompt", "")[:18]) for p in pre])
    if rr.get("done"):
        break
# wait a moment for refill
time.sleep(3)
d, pre = dbstate()
print("final db:", json.dumps(d, ensure_ascii=False), "pre", [(p.get("planIndex"), p.get("prompt", "")[:18]) for p in pre])
print("ailogs count", con.execute("select count(*) from MbtiAiLogs where SessionId=(select Id from MbtiSessions where PublicId=?)", (pid,)).fetchone()[0])
print("sample ask calls log:")
for x in con.execute("select Step, Success, PromptTokens, CompletionTokens, LatencyMs, Substr(Error,1,40) Error from MbtiAiLogs where SessionId=(select Id from MbtiSessions where PublicId=?) order by Id", (pid,)).fetchall():
    print("  ", dict(x))
print("sid", pid)
# cleanup
print("delete", admin.request("DELETE", f"/api/mbti/admin/session/{pid}")[0])
