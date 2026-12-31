import json, sys
from pathlib import Path
ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "scripts"))
import test_mbti_e2e as e2e
e2e.BASE = "http://127.0.0.1:5096"
c = e2e.Client("admin-ai30-early"); c.login("admin", "admin123456")
r = c.api("POST", "/api/mbti/sessions", {"mode": "ai", "consent": True, "targetMinutes": 30}); pid = r["publicId"]
st = c.api("GET", f"/api/mbti/sessions/{pid}/state"); q = st["question"]
for n in range(1, 14):
    rr = c.api("POST", f"/api/mbti/sessions/{pid}/answer", {"questionId": q["id"], "value": [5,4,3,2,1][(n-1)%5], "clientMs": 900})
    q = rr["question"]
s13 = c.api("GET", f"/api/mbti/sessions/{pid}/state")
print("after13", {k: s13["progress"].get(k) for k in ("answered","planned","minEarlyFinish","canEarlyFinish")})
status, obj, _ = c.request("POST", f"/api/mbti/sessions/{pid}/finish", {})
print("finish13", status, obj.get("success"), obj.get("code"), obj.get("message"))
rr = c.api("POST", f"/api/mbti/sessions/{pid}/answer", {"questionId": q["id"], "value": 4, "clientMs": 900})
s14 = c.api("GET", f"/api/mbti/sessions/{pid}/state")
print("after14", {k: s14["progress"].get(k) for k in ("answered","planned","minEarlyFinish","canEarlyFinish")})
fin = c.api("POST", f"/api/mbti/sessions/{pid}/finish", {})
print("finish14", fin.get("success"), fin.get("reportUrl"), fin.get("message"))
rid = (fin.get("reportUrl") or "").rstrip("/").split("/")[-1]
rep = c.api("GET", f"/api/mbti/sessions/{rid}/report")
print("report", rep.get("success"), (rep.get("report") or {}).get("engine"), (rep.get("report") or {}).get("mbti", {}).get("type"), "followups", len((rep.get("report") or {}).get("followUpNotes") or []))
print("delete", c.request("DELETE", f"/api/mbti/admin/session/{pid}")[0])
