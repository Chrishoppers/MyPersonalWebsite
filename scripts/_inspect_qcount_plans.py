# -*- coding: utf-8 -*-
import json, sqlite3, sys
from collections import Counter
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent))
import test_mbti_e2e as e2e

e2e.BASE = "http://127.0.0.1:5091"
DB = Path(__file__).resolve().parent.parent / "App_Data" / "mbti-qcount-test.db"
admin = e2e.Client("admin-plan")
admin.login("admin", "admin123456")
for mode, minutes in (("standard", None), ("full", None), ("ai", 5), ("ai", 10), ("ai", 15)):
    payload = {"mode": mode, "consent": True}
    if minutes:
        payload["targetMinutes"] = minutes
    r = admin.api("POST", "/api/mbti/sessions", payload)
    if not r.get("success"):
        print("start failed", mode, minutes, r); continue
    pid = r["publicId"]
    st = admin.api("GET", f"/api/mbti/sessions/{pid}/state")
    c = sqlite3.connect(DB)
    row = c.execute("select PlanJson, CoreTarget, FollowUpTarget, Mode, TargetMinutes from MbtiSessions where PublicId=?", (pid,)).fetchone()
    c.close()
    plan = json.loads(row[0])
    kinds = Counter(e.get("Kind") or e.get("kind") for e in plan)
    targets = Counter(e.get("Target") or e.get("Axis") or e.get("target") or e.get("axis") for e in plan)
    atts = [e.get("BankItemId") or e.get("bankItemId") for e in plan if (e.get("Kind") or e.get("kind")) == "attention"]
    print(mode, minutes, "pid", pid[:8], "resumed", r.get("resumed"))
    print("  plan n=", len(plan), "kinds", dict(kinds), "targets", dict(targets), "core/follow", row[1], row[2], "Mode", row[3], "TargetMinutes", row[4])
    print("  attention:", atts)
    print("  state keys:", sorted(st.keys()))
    print("  progress:", json.dumps({k: st.get(k) for k in ("planned", "answered", "remainingSeconds", "totalSeconds", "minEarlyFinish", "canEarlyFinish", "elapsedSeconds")}, ensure_ascii=False))
    rd = admin.api("DELETE", f"/api/mbti/admin/session/{pid}")
    print("  deleted:", rd.get("success", rd))
