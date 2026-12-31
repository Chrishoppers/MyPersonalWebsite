# -*- coding: utf-8 -*-
import json, sys, time, sqlite3, re
from pathlib import Path
ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "scripts"))
import test_mbti_e2e as e2e
e2e.BASE = "http://127.0.0.1:5098"
c = e2e.Client("admin-context-live")
c.login("admin", "admin123456")
student = {"lifeStage": "student", "workExperience": "none", "relationship": "single", "focus": "study", "note": "大二在读，最近在准备期末考试。", "truthConfirmed": True}
st, obj, _ = c.request("POST", "/api/mbti/sessions", data={"mode": "ai", "consent": True, "targetMinutes": 30, "userContext": student})
print("CREATE", st, obj.get("success"), obj.get("code"), obj.get("message"))
assert obj.get("success"), obj
pid = obj["publicId"]
time.sleep(3.2)
st, state, _ = c.request("GET", f"/api/mbti/sessions/{pid}/state")
q1 = (state.get("question") or {}).get("prompt") or state.get("questionText") or ""
print("Q1", q1[:80]); print("STATE_KEYS", list(state.keys())[:14])
try:
    db = sqlite3.connect(r"C:\Users\CSH\Desktop\1\App_Data\mbti-context-live-qa.db")
    rows = list(db.execute("select Step, Success, RequestText from MbtiAiLogs where SessionId=(select Id from MbtiSessions where PublicId=?) order by Id", (pid,)))
    print("LOGS", len(rows), [(r[0], r[1]) for r in rows])
    ctxlog = [r for r in rows if r[2] and "【被测试者当前前情" in r[2]]
    print("CTX_PROMPT_LOGS", len(ctxlog))
    for r in ctxlog[:2]:
        rt = r[2]
        print("  has student:", "在校学生" in rt, "| avoid work:", "不要出现同事" in rt, "| avoid romance:", "不要出现伴侣" in rt, "| has note:", "大二在读" in rt)
    if not ctxlog:
        for r in rows[:2]: print("  REQUEST_HEAD", (r[2] or "")[:300].replace("\n", "\\n"))
    allq = [q for q in re.findall(r'"text"\s*:\s*"([^"]+)"', "\n".join((r[2] or "") for r in rows))]
    print("PROMPT_JSON_SAMPLE", allq[:2])
    print("Q1_HAS_WORK", any(w in q1 for w in ("同事", "上司", "老板", "客户", "办公室", "开会")))
    print("Q1_HAS_ROMANCE", any(w in q1 for w in ("伴侣", "恋人", "配偶", "丈夫", "妻子", "婚姻", "约会", "恋爱", "分手")))
    print("Q1_AI_TEXT", any(t in (rows[0][2] if rows else "") for t in [q1[:20]]))
finally:
    st, d, _ = c.request("DELETE", "/api/mbti/admin/session/" + pid)
    print("DELETE", st)
