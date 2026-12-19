#!/usr/bin/env python3
# temporary QA: inspect generated plans for new attention selection
import json, sqlite3
from test_mbti_e2e import Client

admin = Client("admin-plan-test")
admin.login("admin", "admin123456")
for mode, minutes in (("standard", None), ("full", None), ("ai", 5), ("ai", 10), ("ai", 15)):
    payload = {"mode": mode, "consent": True}
    if minutes:
        payload["targetMinutes"] = minutes
    r = admin.api("POST", "/api/mbti/sessions", payload)
    if not r.get("success"):
        print("start failed", mode, minutes, r); continue
    pid = r["publicId"]
    print(mode, minutes, "pid", pid[:8], "resumed", r.get("resumed"))
    c = sqlite3.connect("../App_Data/mbti.db")
    row = c.execute("select PlanJson, CoreTarget, FollowUpTarget from MbtiSessions where PublicId=?", (pid,)).fetchone()
    c.close()
    plan = json.loads(row[0])
    kinds = {}
    atts = []
    for e in plan:
        k = e.get("kind") or e.get("Kind") or e.get("type")
        kinds[k] = kinds.get(k, 0) + 1
        if k == "attention":
            atts.append(e.get("bankItemId") or e.get("BankItemId") or e.get("id"))
    print("count", len(plan), "kinds", kinds, "core/follow", row[1], row[2], "att:", atts)
    # expected: one 1, one 5, one instruction (2/3/4), plus one random
    print("  kinds of att:", [(a, {"ATT-01":"5","ATT-02":"1","ATT-03":"5","ATT-04":"1","ATT-05":"1","ATT-06":"5","ATT-07":"2","ATT-08":"3","ATT-09":"4","ATT-10":"5","ATT-11":"1","ATT-12":"1","ATT-13":"1","ATT-14":"5","ATT-15":"1","ATT-16":"5"}.get(a)) for a in atts])
    rd = admin.api("DELETE", f"/api/mbti/admin/session/{pid}")
    print("  deleted:", rd.get("success", rd))
