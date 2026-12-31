# -*- coding: utf-8 -*-
import json, sys
from pathlib import Path
ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "scripts"))
import test_mbti_e2e as e2e
e2e.BASE = "http://127.0.0.1:5097"
c = e2e.Client("admin-context-export")
c.login("admin", "admin123456")
st, obj, _ = c.request("POST", "/api/mbti/sessions", data={
    "mode": "ai", "consent": True, "targetMinutes": 30,
    "userContext": {"lifeStage": "student", "workExperience": "none", "relationship": "single", "focus": "study", "note": "导出测试：大二在读。", "truthConfirmed": True},
})
assert obj.get("success"), obj
pid = obj["publicId"]
try:
    st, ex, raw = c.request("GET", "/api/mbti/me/export")
    assert st == 200, (st, raw[:200])
    if isinstance(ex, str):
        ex = json.loads(ex.lstrip("\ufeff"))
    sessions = ex.get("sessions") or ex.get("data", {}).get("sessions") or []
    assert sessions, "no sessions in export; keys=" + str(list(ex.keys())[:20])
    sess = next((x for x in sessions if x.get("publicId") == pid), None)
    assert sess is not None, "created session missing from export"
    uc = sess.get("userContext")
    assert uc and uc.get("lifeStage") == "在校学生" and uc.get("workExperience") == "暂无职场经历" and uc.get("relationship") == "单身" and uc.get("focus") == "学业与成长", uc
    assert uc.get("note") == "导出测试：大二在读。" and uc.get("truthConfirmed") is True, uc
    assert "在校学生" in uc.get("summary", ""), uc
    print("EXPORT_OK", json.dumps(uc, ensure_ascii=False))
finally:
    st, rd, _ = c.request("DELETE", "/api/mbti/admin/session/" + pid)
    print("DELETE", st)
