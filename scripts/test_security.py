#!/usr/bin/env python3
"""Authorization, score-leak and IDOR checks for EIDOLON."""
import json
import sys
import urllib.error
import urllib.request
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from test_mbti_e2e import BASE, Client  # noqa: E402

DEMO_REPORT = "9f772944e09c4833986fb753cbb33e94"
DEMO_STANDARD = "f0b47e5bec8d41fcb206846d97563725"


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


def raw_get(path):
    opener = urllib.request.build_opener(NoRedirect)
    try:
        with opener.open(BASE + path, timeout=15) as r:
            return r.status, r.headers.get("Location", "")
    except urllib.error.HTTPError as e:
        return e.code, e.headers.get("Location", "")


def main():
    guest = Client("guest")
    st, loc = raw_get(f"/Mbti/Test/{DEMO_STANDARD}")
    print("GUEST TEST PAGE", st, loc)
    assert st in (301, 302) and "/Auth/Login" in loc
    st, loc = raw_get(f"/Mbti/Report/{DEMO_REPORT}")
    print("GUEST REPORT PAGE", st, loc)
    assert st in (301, 302) and "/Auth/Login" in loc
    st, loc = raw_get("/Admin/Mbti")
    print("GUEST ADMIN PAGE", st, loc)
    assert st in (301, 302) and "/Auth/Login" in loc

    ov = guest.request("GET", "/api/mbti/overview")[1]
    assert ov["loggedIn"] is False
    r = guest.request("POST", "/api/mbti/sessions", data={"mode": "standard", "consent": True})[1]
    print("GUEST START", r)
    assert r.get("code") == "login_required"
    r = guest.request("GET", f"/api/mbti/sessions/{DEMO_STANDARD}/state")[1]
    print("GUEST STATE", r)
    assert r.get("code") == "login_required"
    r = guest.request("POST", "/api/mbti/admin/settings", data={})[0]
    print("GUEST ADMIN API", r)
    assert r == 403

    demo = Client("demo")
    demo.login("demo", "demo123456")
    st, loc = raw_get(f"/Mbti/Report/{DEMO_REPORT}")  # guest/non-session for this raw opener
    r = demo.request("GET", f"/api/mbti/sessions/{DEMO_REPORT}/report")[1]
    print("OWNER REPORT API", r.get("success"), r.get("isOwner"))
    assert r.get("success") and r.get("isOwner") is True
    st, obj, _ = demo.request("POST", "/api/mbti/admin/quota", data={"userId": 2, "weeklyLimit": 9})
    print("DEMO ADMIN QUOTA", st)
    assert st == 403

    admin = Client("admin")
    admin.login("admin", "admin123456")
    r = admin.request("GET", f"/api/mbti/sessions/{DEMO_REPORT}/report")[1]
    print("ADMIN REPORT API", r.get("success"), r.get("isAdminViewer"))
    assert r.get("success") and r.get("isAdminViewer") is True
    st, loc = raw_get(f"/Mbti/Report/{DEMO_REPORT}")  # this opener has no session -> still login
    assert st in (301, 302)

    # Score-leak audit on an in-progress session. Admin bypass lets us create one without using demo quota.
    started = admin.request("POST", "/api/mbti/sessions", data={"mode": "ai", "targetMinutes": 5, "consent": True})[1]
    assert started.get("success"), started
    pid = started["publicId"]
    try:
        state = admin.request("GET", f"/api/mbti/sessions/{pid}/state")[1]
        outer = set(state.keys())
        q = state.get("question") or {}
        qkeys = set(q.keys())
        dump = json.dumps({"question": q, "progress": state.get("progress"), "session": state.get("session")}, ensure_ascii=False)
        banned = ["axis", "Axis", "leftPercent", "rightPercent", "validity", "mbtiType", "preference", "borderline", "EI", "SN", "TF", "JP", "scores", "dimension"]
        found = [w for w in banned if w in dump]
        print("STATE KEYS", sorted(outer), "| QUESTION KEYS", sorted(qkeys), "| banned fields found:", found)
        assert not found, f"possible score leak: {found}"
        assert qkeys <= {"id", "text", "index", "plannedTotal", "isFollowUp", "stage", "hint"}
        # in-progress other-user access by demo should be forbidden
        d = demo.request("GET", f"/api/mbti/sessions/{pid}/state")[1]
        print("OTHER USER STATE", d.get("code"))
        assert d.get("code") == "forbidden"
    finally:
        dele = admin.request("DELETE", f"/api/mbti/admin/session/{pid}")[1]
        print("CLEANUP", dele.get("success"))
    print("SECURITY CHECKS PASSED")


if __name__ == "__main__":
    main()
