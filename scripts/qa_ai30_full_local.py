import json, sys, time
from pathlib import Path
ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "scripts"))
import test_mbti_e2e as e2e
e2e.BASE = "http://127.0.0.1:5095"
c = e2e.Client("admin-ai30-fulllocal"); c.login("admin", "admin123456")
for mins, exp, early in ((30, 44, 14), (40, 60, 20), (50, 76, 26)):
    t0 = time.time()
    r = c.api("POST", "/api/mbti/sessions", {"mode": "ai", "consent": True, "targetMinutes": mins})
    assert r.get("success"), r
    pid = r["publicId"]
    st = c.api("GET", f"/api/mbti/sessions/{pid}/state")
    print("mode", mins, {k: st["progress"].get(k) for k in ("planned", "minEarlyFinish")}, "expect", exp, early)
    if mins == 30:
        url = e2e.answer_loop(c, pid, [5,4,3,2,1,4,3,2,5,1], 0.0, "ai30-local")
        rep = e2e.fetch_report(c, url)
        print("local report", rep.get("report", {}).get("engine"), rep.get("report", {}).get("mbti", {}).get("type"), "followups", len(rep.get("report", {}).get("followUpNotes") or []), "secs", round(time.time()-t0, 1))
    print("delete", c.request("DELETE", f"/api/mbti/admin/session/{pid}")[0])
