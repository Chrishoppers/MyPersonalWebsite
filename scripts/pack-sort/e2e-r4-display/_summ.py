# -*- coding: utf-8 -*-
import json,io,sys,glob,os
sys.stdout=io.TextIOWrapper(sys.stdout.buffer,encoding="utf-8")
for f in sorted(glob.glob("scripts/pack-sort/e2e-r4-display/report-*.json")):
    r=json.load(open(f,encoding="utf-8"))
    print(os.path.basename(f), "| tag", r.get("tag"), "| passed", r.get("passed"), "| failed", r.get("failed"), "| shots", len(r.get("shots",[])), "| checks", len(r.get("checks",[])), "| fatal", r.get("fatal"))
g=json.load(open("scripts/pack-sort/e2e-r4-display/report-goods-1440.json",encoding="utf-8"))
c=g.get("context",{})
print("GOODS keys:", list(c.keys())[:20])
for k in ("created","stateAfterJoin","finalState","voiceSummary","summary","leaderboard"):
    if k in c: print(" ", k, "=", json.dumps(c[k],ensure_ascii=False)[:600])
t=json.load(open("scripts/pack-sort/e2e-r4-display/report-timed-out-1440.json",encoding="utf-8"))
tc=t.get("context",{})
print("TIMEOUT keys:", list(tc.keys())[:24])
for k in ("stateAfter","timing","finishLb","history","rankedSample"):
    if k in tc: print(" ", k, "=", json.dumps(tc[k],ensure_ascii=False)[:500])
r=json.load(open("scripts/pack-sort/e2e-r4-display/report-regress-1440.json",encoding="utf-8"))
rc=r.get("context",{})
for m in ("digital","physical"):
    fl=rc.get("flows",{}).get(m,{})
    print("REGRESS", m, "sid", fl.get("sid"), "events", [e.get("type") for e in fl.get("events",[])])
l=json.load(open("scripts/pack-sort/e2e-r4-display/report-r4-landing-1440.json",encoding="utf-8"))
print("LANDING checks:", [c["name"][:34] for c in l.get("checks",[])][:4], "...")
