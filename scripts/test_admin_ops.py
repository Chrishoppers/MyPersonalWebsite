#!/usr/bin/env python3
"""Additional backend verification: settings, permissions, export, delete, gating, hard-delete."""
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from test_mbti_e2e import Client  # noqa: E402


def main():
    admin = Client("admin")
    admin.login("admin", "admin123456")
    demo = Client("demo")
    demo.login("demo", "demo123456")

    dash = admin.api("GET", "/api/mbti/admin/dashboard")
    s0 = dash["settings"]
    print("SETTINGS BEFORE", {k: s0[k] for k in ("weeklyLimit", "fullEnabled", "aiEnabled", "allowTitleVisibility", "homeBannerEnabled", "publicWallEnabled")})

    # --- settings save ---
    payload = {k: s0[k] for k in ("weeklyLimit", "standardEnabled", "fullEnabled", "aiEnabled", "followUpEnabled", "maxFollowUps", "aiUnlockDays", "publicWallEnabled", "homeBannerEnabled", "defaultVisibility", "allowTitleVisibility", "dataRetentionDays")}
    payload["weeklyLimit"] = 2
    payload["fullEnabled"] = False
    payload["homeBannerEnabled"] = False
    r = admin.api("POST", "/api/mbti/admin/settings", payload)
    print("SETTINGS SAVE", r.get("success"), r.get("message"))
    ov = demo.api("GET", "/api/mbti/overview")
    print("DEMO SEES", {"weeklyLimit": ov["settings"]["weeklyLimit"], "fullEnabled": ov["settings"]["fullEnabled"], "homeBannerEnabled": ov["settings"]["homeBannerEnabled"], "quotaLimit": ov["quota"]["limit"]})
    assert ov["settings"]["weeklyLimit"] == 2 and ov["settings"]["fullEnabled"] is False
    home = demo.request("GET", "/")
    html = home[1] if isinstance(home[1], str) else ""
    print("HOME showcase hidden when banner off:", "eidolonHome" not in html)
    assert "eidolonHome" not in html
    start_full = demo.request("POST", "/api/mbti/sessions", data={"mode": "full", "consent": True})[1]
    print("FULL DISABLED START", start_full)
    assert start_full.get("code") == "disabled" or start_full.get("code") == "quota_exhausted"
    # restore
    payload["weeklyLimit"] = s0["weeklyLimit"]
    payload["fullEnabled"] = s0["fullEnabled"]
    payload["homeBannerEnabled"] = s0["homeBannerEnabled"]
    r = admin.api("POST", "/api/mbti/admin/settings", payload)
    print("SETTINGS RESTORE", r.get("success"))
    assert r.get("success")

    # --- permission check ---
    st, obj, _ = demo.request("POST", "/api/mbti/admin/settings", data=payload)
    print("NON-ADMIN SETTINGS", st, str(obj)[:120])
    assert st == 403

    # --- AI gating for demo (unlock already used) ---
    start_ai = demo.request("POST", "/api/mbti/sessions", data={"mode": "ai", "targetMinutes": 5, "consent": True})[1]
    print("AI GATED", start_ai.get("success"), start_ai.get("code"), start_ai.get("message"))
    assert start_ai.get("code") == "ai_locked"

    # --- export demo ---
    st, txt, headers = demo.request("GET", "/api/mbti/me/export", raw=True)
    data = json.loads(txt.lstrip("\ufeff"))
    print("EXPORT", st, "sessions", len(data["sessions"]), "titles", len(data["titles"]), "consents", len(data["consents"]), "keys", sorted(data.keys()))
    assert st == 200 and len(data["sessions"]) >= 4 and len(data["titles"]) >= 4 and len(data["consents"]) >= 4
    a0 = data["sessions"][0]["answers"][0]
    print("EXPORT ANSWER KEYS", sorted(a0.keys()))

    # --- admin hard delete on a throwaway session ---
    throw = admin.api("POST", "/api/mbti/sessions", {"mode": "ai", "targetMinutes": 5, "consent": True})
    print("THROW START", throw.get("success"), throw.get("publicId"))
    assert throw.get("success")
    pid = throw["publicId"]
    state = admin.api("GET", f"/api/mbti/sessions/{pid}/state")
    q = state["question"]
    admin.api("POST", f"/api/mbti/sessions/{pid}/answer", {"questionId": q["id"], "value": 4, "clientMs": 800})
    note = admin.api("POST", f"/api/mbti/admin/session/{pid}/note", {"adminNote": "临时测试记录，待删除"})
    print("NOTE SAVE", note.get("success"))
    dr = admin.api("DELETE", f"/api/mbti/admin/session/{pid}")
    print("HARD DELETE", dr.get("success"), dr.get("message"))
    st, obj, _ = admin.request("GET", f"/api/mbti/admin/session/{pid}")
    body = obj if isinstance(obj, dict) else {}
    print("DETAIL AFTER DELETE", st, body.get("success"), body.get("message"))
    assert body.get("success") is False

    # --- admin data rights (export/delete/restore founder title) ---
    st, txt2, _ = admin.request("GET", "/api/mbti/me/export", raw=True)
    ad = json.loads(txt2.lstrip("\ufeff"))
    print("ADMIN EXPORT", st, "titles", [(t["title"], t["source"]) for t in ad["titles"]], "sessions", len(ad["sessions"]))
    delr = admin.api("DELETE", "/api/mbti/me/data")
    print("ADMIN DELETE MY DATA", delr.get("success"), {k: delr.get(k) for k in ("deletedSessions", "deletedAnswers", "deletedTitles")})
    ov2 = admin.api("GET", "/api/mbti/overview")
    print("ADMIN AFTER DELETE titles", ov2["titles"], "profile", ov2["profile"])
    # restore founder title via admin API
    rest = admin.api("POST", "/api/mbti/admin/user-title", {"userId": 1, "title": "星图引路人", "subtitle": "EIDOLON · 创始人", "mbtiType": "ENFJ", "rarity": "SSR", "note": "创始人"})
    print("RESTORE TITLE", rest.get("success"), rest.get("message"))

    # final sanity dashboard
    d2 = admin.api("GET", "/api/mbti/admin/dashboard")
    print("FINAL STATS", {k: d2["stats"][k] for k in ("totalSessions", "completedSessions", "totalExplorers", "publicProfiles", "totalTitles")})
    print("ADMIN OPS PASSED")


if __name__ == "__main__":
    main()
