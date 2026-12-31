import json, os, sys, time
from pathlib import Path
ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "scripts"))
import test_mbti_e2e as e2e
e2e.BASE = os.environ.get("MBTI_QA_BASE", "http://127.0.0.1:5095")
DB_PATH = os.environ.get("MBTI_QA_DB", str(ROOT / "App_Data" / "mbti-prefetch-test.db"))
admin = e2e.Client("admin-ai30-smoke")
admin.login("admin", "admin123456")
ov = admin.api("GET", "/api/mbti/overview")
print("durations", [(d["minutes"], d["questions"], d["minEarlyFinish"]) for d in ov["settings"]["aiDurations"]])
r = admin.api("POST", "/api/mbti/sessions", {"mode": "ai", "consent": True, "targetMinutes": 30})
print("create", json.dumps({k: r.get(k) for k in ("success", "publicId", "error", "code")}, ensure_ascii=False))
pid = r.get("publicId")
st = admin.api("GET", f"/api/mbti/sessions/{pid}/state")
print("state keys", sorted(st.keys()))
print("progress", json.dumps(st.get("progress"), ensure_ascii=False))
print("question", json.dumps(st.get("question"), ensure_ascii=False)[:220])
# DB inspect
import sqlite3
con = sqlite3.connect(DB_PATH)
row = con.execute("select Id, TargetMinutes, CoreTarget, PrefetchedQuestionsJson from MbtiSessions where PublicId=?", (pid,)).fetchone()
print("db", row[0], row[1], row[2], (row[3] or "")[:500])
# answer 3 questions
PAT = [4, 2, 5, 1, 3, 4, 2, 5, 3, 1]
for i in range(3):
    q = st["question"]
    resp = admin.api("POST", f"/api/mbti/sessions/{pid}/answer", {"questionId": q["id"], "value": PAT[i], "clientMs": 900})
    print("answer", i + 1, resp.get("success"), "terminated" in resp, "next id", (resp.get("question") or {}).get("id"))
    st = admin.api("GET", f"/api/mbti/sessions/{pid}/state")
    print("  progress", json.dumps(st.get("progress"), ensure_ascii=False))
    row = con.execute("select PrefetchedQuestionsJson, AiCalls from MbtiSessions where PublicId=?", (pid,)).fetchone()
    try:
        pre = json.loads(row[0] or "[]")
        print("  prefetched", [(p.get("sequence"), (p.get("question") or {}).get("text", "")[:24]) for p in pre], "aicalls", row[1])
    except Exception as ex:
        print("  prefetched raw", (row[0] or "")[:300], ex)
print("sid", pid)
# leave open for browser inspection? delete to cleanup
print("delete", admin.request("DELETE", f"/api/mbti/admin/session/{pid}")[0])
