import json, sys, re, time, html as htmllib
from pathlib import Path
ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "scripts"))
import test_mbti_e2e as e2e
e2e.BASE = "http://127.0.0.1:5097"

c = e2e.Client("admin-context-api")
c.login("admin", "admin123456")
for leftover in ("d96a06a6c935412d87f52fadbf30b37d", "39f030d44a69402d96ab344cc6ddb7b4", "0783366a09694a298eda2ecda08ec5a3", "ae5d121ef520401c981ffd4235643ce9", "336cdd0780434b9ea05609ee0ca7f189", "241c7911ad84493bb99397ab8c522105", "50db85b8b7264b72990040cce28221fb"):
    c.request("DELETE", f"/api/mbti/admin/session/{leftover}")

student = {
    "lifeStage": "student", "workExperience": "none", "relationship": "single",
    "focus": "study", "note": "大二在读，最近在准备期末考试，也在社团负责活动。", "truthConfirmed": True,
}

def post(payload):
    return c.request("POST", "/api/mbti/sessions", data=payload)

def expect(title, cond, extra=""):
    print(("PASS " if cond else "FAIL ") + title + ((" | " + str(extra)) if extra else ""))
    if not cond: raise AssertionError(title)

# 1. AI without context must be rejected and must not create a session
st, obj, _ = post({"mode": "ai", "consent": True, "targetMinutes": 30})
expect("AI no context -> context_required", st == 200 and isinstance(obj, dict) and obj.get("success") is False and obj.get("code") == "context_required", {"http": st, "body": obj})
ov = c.api("GET", "/api/mbti/overview")
expect("no active session after rejected start", not ov.get("activeSession"), ov.get("activeSession"))

# 2. Missing truth confirm must be rejected
bad = dict(student); bad.pop("truthConfirmed")
st, obj, _ = post({"mode": "ai", "consent": True, "targetMinutes": 30, "userContext": bad})
expect("truthConfirmed missing -> context_required", st == 200 and obj.get("success") is False and obj.get("code") == "context_required" and "真实" in (obj.get("message") or ""), {"http": st, "body": obj})

# 3. Invalid codes rejected
bad = dict(student); bad["lifeStage"] = "hacker"
st, obj, _ = post({"mode": "ai", "consent": True, "targetMinutes": 30, "userContext": bad})
expect("invalid lifeStage -> context_required", st == 200 and obj.get("success") is False and obj.get("code") == "context_required", obj)

# 4. Standard mode must not require context
st, obj, _ = post({"mode": "standard", "consent": True})
expect("standard mode needs no context", st == 200 and obj.get("success"), {"http": st, "publicId": obj.get("publicId")})
std_pid = obj.get("publicId")
c.request("DELETE", f"/api/mbti/admin/session/{std_pid}")

# 5. Valid AI start with student context
st, obj, _ = post({"mode": "ai", "consent": True, "targetMinutes": 30, "userContext": student})
expect("AI valid student context -> session", st == 200 and obj.get("success"), {"http": st, "body": obj})
pid = obj["publicId"]
state = c.api("GET", f"/api/mbti/sessions/{pid}/state")
prog = state["progress"]
expect("planned 44 + minEarlyFinish 14", prog.get("planned") == 44 and prog.get("minEarlyFinish") == 14, prog)

# 6. Walk through all questions; collect prompts & ensure adapted local bank text
banned_work = ["同事", "上司", "老板", "领导", "下属", "客户", "职场", "办公室", "公司", "岗位", "职位", "加班", "绩效", "业绩", "升职", "加薪", "跳槽", "辞职", "裁员", "出差", "应酬", "开会", "汇报", "工位", "上班"]
banned_love = ["伴侣", "恋人", "爱人", "配偶", "丈夫", "妻子", "男朋友", "女朋友", "男友", "女友", "婚姻", "结婚", "已婚", "离婚", "婚育", "育儿", "怀孕", "约会", "恋爱", "分手", "另一半"]
q = state["question"]; prompts = []; followups = 0; n = 0
pat = [5, 4, 3, 2, 1, 4, 3, 2, 5, 1]
while True:
    n += 1
    if q.get("isFollowUp"): followups += 1
    prompts.append({"id": q.get("id"), "text": q.get("text"), "isFollowUp": bool(q.get("isFollowUp")), "axis": q.get("axis")})
    r = c.api("POST", f"/api/mbti/sessions/{pid}/answer", {"questionId": q["id"], "value": pat[(n - 1) % len(pat)], "clientMs": 400})
    if r.get("done"):
        report_url = r.get("reportUrl"); break
    q = r["question"]
print("answered", n, "followups", followups)
all_text = "\n".join(p["text"] + " " + (p.get("axis") or "") for p in prompts)
hit_work = sorted({w for w in banned_work if w in all_text})
hit_love = sorted({w for w in banned_love if w in all_text})
expect("student route has no blocked work words in question prompts", not hit_work, hit_work)
expect("single route has no blocked romance words in question prompts", not hit_love, hit_love)
expect("all 44 core prompts returned", n - followups == 44, {"total": n, "followups": followups})
print("sample prompts:")
for p in prompts[:4]: print("  ", p["id"], "|", p["text"])
for p in prompts:
    if any(k in p["text"] for k in ("同学", "老师", "小组", "社团", "学习", "朋友", "家人", "亲近")):
        print("  adapted:", p["id"], "|", p["text"])

# 7. Report carries context summary only to owner/admin, not scores
rep = c.api("GET", f"/api/mbti/sessions/{pid}/report")
rr = rep.get("report", {})
print("report keys:", sorted(rr.keys()))
print("userContext summary:", json.dumps(rr.get("userContextSummary"), ensure_ascii=False)[:600])
expect("report has user context summary", bool(rr.get("userContextSummary")), rr.get("userContextSummary"))
expect("report engine local", rr.get("engine") == "local", rr.get("engine"))

# 8. Admin detail/CSV surfaces context; export answers CSV works
adm = c.api("GET", f"/api/mbti/admin/session/{pid}")
print("admin detail userContext:", json.dumps((adm.get("session") or {}).get("userContextText"), ensure_ascii=False)[:600])
expect("admin detail carries context", bool((adm.get("session") or {}).get("userContextText")) and "在校学生" in (adm.get("session") or {}).get("userContextText", ""), list((adm.get("session") or {}).keys()))
st, csv_text, _ = c.request("GET", f"/api/mbti/admin/export/answers?publicId={pid}", raw=True)
expect("admin answers CSV 200 and has context header", st == 200 and "AI前情" in csv_text and "在校学生" in csv_text, {"http": st, "len": len(csv_text or "")})
st, csv2, _ = c.request("GET", "/api/mbti/admin/export/sessions", raw=True)
expect("admin sessions CSV includes context", st == 200 and "AI前情" in csv2 and "在校学生" in csv2, {"http": st, "len": len(csv2 or "")})

# 9. Me overview exposes context summary; report page renders context
ov = c.api("GET", "/api/mbti/overview")
print("overview latest:", json.dumps(ov.get("latestReport"), ensure_ascii=False)[:400])
st, html, _ = c.request("GET", report_url, raw=True)
plain_html = htmllib.unescape(html or "")
expect("report HTML 200 and renders 前情 section", st == 200 and "前情" in plain_html and "在校学生" in plain_html, {"http": st, "len": len(html or "")})

print("DELETE", c.request("DELETE", f"/api/mbti/admin/session/{pid}")[0])
print("ALL CONTEXT API CHECKS PASSED")
