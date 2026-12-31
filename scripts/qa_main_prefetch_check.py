import json, sqlite3, sys, time
from pathlib import Path
ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "scripts"))
import test_mbti_e2e as e2e
e2e.BASE = "http://127.0.0.1:5088"
DB = ROOT / "App_Data" / "mbti.db"
c = e2e.Client("main-prefetch-check"); c.login("admin", "admin123456")
r = c.api("GET", "/api/mbti/overview")
print("aiDurations", [(d["minutes"], d["questions"], d["minEarlyFinish"]) for d in r["settings"]["aiDurations"]])
rr = c.api("POST", "/api/mbti/sessions", {"mode": "ai", "consent": True, "targetMinutes": 30})
print("create", rr.get("success"), rr.get("publicId"), rr.get("message"))
pid = rr["publicId"]
st = c.api("GET", f"/api/mbti/sessions/{pid}/state"); q = st["question"]
print("initial", q["text"][:30], "progress", {k: st["progress"].get(k) for k in ("answered", "planned", "minEarlyFinish")})
for i in range(30):
    time.sleep(0.3)
    con = sqlite3.connect(DB); con.row_factory = sqlite3.Row
    row = con.execute("select PrefetchedQuestionsJson from MbtiSessions where PublicId=?", (pid,)).fetchone()
    pre = json.loads(row[0] or "[]") if row else []
    if len(pre) >= 3: break
print("prefetch after", round((i + 1) * 0.3, 1), "s:", [(p["planIndex"], p["prompt"][:16]) for p in pre])
t0 = time.time(); ans = c.api("POST", f"/api/mbti/sessions/{pid}/answer", {"questionId": q["id"], "value": 4, "clientMs": 900}); dt = time.time() - t0
nq = ans.get("question") or {}
print("answer", round(dt * 1000), "ms next", nq.get("text", "")[:24], "isCached", any(p["prompt"] == nq.get("text", "") for p in pre))
con = sqlite3.connect(DB)
print("ailogs", con.execute("select count(*), sum(Success) from MbtiAiLogs where SessionId=(select Id from MbtiSessions where PublicId=?)", (pid,)).fetchone())
print("delete", c.request("DELETE", f"/api/mbti/admin/session/{pid}")[0])
