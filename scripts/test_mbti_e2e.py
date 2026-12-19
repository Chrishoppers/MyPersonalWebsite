#!/usr/bin/env python3
"""End-to-end verification for the EIDOLON personality feature.

Uses only the Python standard library. Cookies + antiforgery token are handled.
Run against the locally running dev server on http://127.0.0.1:5088.
"""
import argparse
import http.cookiejar
import json
import re
import sys
import time
import urllib.error
import urllib.parse
import urllib.request

BASE = "http://127.0.0.1:5088"


class Client:
    def __init__(self, name="client"):
        self.name = name
        self.jar = http.cookiejar.CookieJar()
        self.opener = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(self.jar))
        self.opener.addheaders = [("User-Agent", "Mozilla/5.0 EIDOLON-E2E")]
        self.csrf = ""

    def request(self, method, path, data=None, headers=None, raw=False, timeout=180):
        url = BASE + path
        body = None
        hdrs = dict(headers or {})
        if data is not None:
            if isinstance(data, (dict, list)):
                body = json.dumps(data, ensure_ascii=False).encode("utf-8")
                hdrs.setdefault("Content-Type", "application/json; charset=utf-8")
            elif isinstance(data, str):
                body = data.encode("utf-8")
            else:
                body = data
        req = urllib.request.Request(url, data=body, headers=hdrs, method=method)
        try:
            with self.opener.open(req, timeout=timeout) as resp:
                content = resp.read()
                text = content.decode("utf-8", errors="replace")
                return resp.status, text if raw else self._parse(text), dict(resp.headers)
        except urllib.error.HTTPError as e:
            content = e.read().decode("utf-8", errors="replace")
            return e.code, content if raw else self._parse(content), dict(e.headers)

    @staticmethod
    def _parse(text):
        try:
            return json.loads(text)
        except Exception:
            return text

    def login(self, username, password, return_url="/"):
        status, text, _ = self.request("GET", "/Auth/Login")
        if status != 200:
            raise RuntimeError(f"login page failed: {status} {text[:300]}")
        m = re.search(r'name="__RequestVerificationToken"[^>]*value="([^"]+)"', text)
        if not m:
            m = re.search(r'value="([^"]+)"[^>]*name="__RequestVerificationToken"', text)
        if not m:
            raise RuntimeError("antiforgery token not found")
        self.csrf = m.group(1)
        form = urllib.parse.urlencode({
            "username": username,
            "password": password,
            "returnUrl": return_url,
            "__RequestVerificationToken": self.csrf,
        })
        status, text, _ = self.request("POST", "/Auth/Login", data=form, raw=True,
                                       headers={"Content-Type": "application/x-www-form-urlencoded"})
        if status != 200:
            raise RuntimeError(f"login POST failed: {status} {text[:400]}")
        status, ov, _ = self.request("GET", "/api/mbti/overview")
        if not (isinstance(ov, dict) and ov.get("loggedIn")):
            raise RuntimeError(f"login did not establish session: {ov}")
        print(f"[{self.name}] logged in as {ov.get('username')} (admin={ov.get('isAdmin')})")
        return ov

    def api(self, method, path, data=None):
        status, obj, _ = self.request(method, path, data=data)
        if status != 200:
            raise RuntimeError(f"{method} {path} -> HTTP {status}: {str(obj)[:500]}")
        if isinstance(obj, dict) and obj.get("success") is False and obj.get("code") not in ("stale_question",):
            raise RuntimeError(f"{method} {path} -> API failure: {obj}")
        return obj


def summary(ov):
    print("  overview:", json.dumps({
        "quota": ov.get("quota"),
        "active": ov.get("activeSession"),
        "unlock": ov.get("unlock"),
        "latest": ov.get("latestReport"),
        "titles": [t.get("title") for t in ov.get("titles", [])],
    }, ensure_ascii=False))


def start_session(c, mode, minutes=None, consent=True):
    payload = {"mode": mode, "consent": consent}
    if minutes is not None:
        payload["targetMinutes"] = minutes
    r = c.api("POST", "/api/mbti/sessions", payload)
    print(f"  start {mode}:", json.dumps({k: r.get(k) for k in ("success", "resumed", "publicId", "modeLabel", "message")}, ensure_ascii=False))
    if not r.get("success"):
        raise RuntimeError(f"start failed: {r}")
    return r["publicId"]


def answer_loop(c, public_id, values, delay=0.0, label=""):
    """Answer until done. Returns report URL."""
    pattern = list(values)
    state = c.api("GET", f"/api/mbti/sessions/{public_id}/state")
    if state.get("done"):
        return state.get("reportUrl")
    q = state["question"]
    n = 0
    followups = 0
    while True:
        n += 1
        value = pattern[(n - 1) % len(pattern)]
        if q.get("isFollowUp"):
            followups += 1
        if delay:
            time.sleep(delay)
        r = c.api("POST", f"/api/mbti/sessions/{public_id}/answer", {
            "questionId": q["id"], "value": value, "clientMs": int(delay * 1000) if delay else 400,
        })
        if r.get("done"):
            print(f"  [{label}] answered {n} (followups={followups}) -> done: {r.get('reportSummary')}")
            return r.get("reportUrl")
        q = r["question"]
        if n % 10 == 0:
            print(f"  [{label}] progress {r['progress']['answered']}/{r['progress']['planned']} ({r['progress']['percent']}%)")


def fetch_report(c, report_url):
    public_id = report_url.rstrip("/").split("/")[-1]
    r = c.api("GET", f"/api/mbti/sessions/{public_id}/report")
    rep = r["report"]
    print("  report:", json.dumps({
        "type": rep["mbti"]["type"], "title": rep["mbti"]["title"],
        "engine": rep.get("engine"), "engineLabel": rep.get("engineLabel"),
        "validity": rep["validity"]["score"], "followUps": len(rep.get("followUpNotes", [])),
        "systems": list((rep.get("systems") or {}).keys()),
        "dimensions": [(d["axis"], d["leftPercent"], d["rightPercent"], d["isBorderline"], d["followUpAsked"]) for d in rep["mbti"]["dimensions"]],
    }, ensure_ascii=False))
    return r


def admin_dashboard(c):
    d = c.api("GET", "/api/mbti/admin/dashboard")
    print("  admin stats:", json.dumps(d["stats"], ensure_ascii=False))
    print("  admin ai:", json.dumps(d["ai"], ensure_ascii=False))
    print("  users:", [(u["username"], u["effectiveLimit"], u["used"], u["unlimited"], u["aiUnlockCount"]) for u in d["users"]])
    return d


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("flow", choices=["smoke", "standard", "ai", "admin", "quota", "all"])
    ap.add_argument("--delay", type=float, default=0.0)
    args = ap.parse_args()

    if args.flow in ("smoke", "all"):
        demo = Client("demo")
        ov = demo.login("demo", "demo123456")
        summary(ov)
        admin = Client("admin")
        aov = admin.login("admin", "admin123456")
        admin_dashboard(admin)

    if args.flow in ("standard", "all"):
        demo = Client("demo")
        ov = demo.login("demo", "demo123456")
        pid = start_session(demo, "standard")
        rep = fetch_report(demo, answer_loop(demo, pid, [4, 5, 4, 3, 5, 4, 2, 4, 5, 3, 4, 4], args.delay, "standard"))
        after = demo.api("GET", "/api/mbti/overview")
        summary(after)
        print("  AI unlock after standard:", after["unlock"])
        again = demo.api("POST", "/api/mbti/sessions", {"mode": "full", "consent": True})
        print("  second weekly base start:", json.dumps(again, ensure_ascii=False))

    if args.flow in ("ai", "all"):
        demo = Client("demo")
        ov = demo.login("demo", "demo123456")
        pid = start_session(demo, "ai", 5)
        rep = fetch_report(demo, answer_loop(demo, pid, [4, 5, 4, 3, 5, 4, 2, 4, 5, 3, 4, 4], args.delay, "ai-5min"))
        after = demo.api("GET", "/api/mbti/overview")
        summary(after)

    if args.flow in ("admin", "all"):
        admin = Client("admin")
        admin.login("admin", "admin123456")
        d = admin_dashboard(admin)
        sessions = admin.api("GET", "/api/mbti/admin/sessions?page=1&pageSize=20")
        print("  sessions:", sessions["total"], [(s["username"], s["mode"], s["status"], s["mbtiType"], s["title"]) for s in sessions["items"][:5]])
        if sessions["items"]:
            pid = sessions["items"][0]["publicId"]
            det = admin.api("GET", f"/api/mbti/admin/session/{pid}")
            print("  detail:", det["session"]["username"], det["session"]["mode"], "answers=", len(det["answers"]), "aiLogs=", len(det["aiLogs"]), "report=", bool(det.get("report")))
        for path in ("/api/mbti/admin/export/sessions", "/api/mbti/admin/export/tokens", "/api/mbti/admin/export/answers"):
            st, txt, _ = admin.request("GET", path, raw=True)
            print(f"  export {path}: HTTP {st}, bytes={len(txt.encode('utf-8'))}")

    if args.flow in ("quota", "all"):
        admin = Client("admin")
        admin.login("admin", "admin123456")
        demo = Client("demo")
        demo.login("demo", "demo123456")
        r = admin.api("POST", "/api/mbti/admin/quota", {"userId": 2, "weeklyLimit": 2, "note": "E2E 测试配额"})
        print("  set quota:", r)
        ov = demo.api("GET", "/api/mbti/overview")
        print("  demo quota after override:", ov["quota"])
        r = admin.api("POST", "/api/mbti/admin/quota/reset", {"userId": 2})
        print("  reset quota:", r)
        ov = demo.api("GET", "/api/mbti/overview")
        print("  demo quota after reset:", ov["quota"])
        r = admin.api("POST", "/api/mbti/admin/quota", {"userId": 2, "weeklyLimit": None, "note": None})
        print("  clear quota:", r)


if __name__ == "__main__":
    main()
