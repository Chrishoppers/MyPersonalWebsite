import json,io,sys
sys.stdout=io.TextIOWrapper(sys.stdout.buffer,encoding="utf-8")
r=json.load(open("scripts/pack-sort/e2e-r4-display/report-regress-1440.json",encoding="utf-8"))
d=r["context"]["flows"]["digital"]["stages"]; p=r["context"]["flows"]["physical"]["stages"]
print("A1 ws:", (d["step1"]["wsText"] or "")[-260:])
print("A2 specOpts:", d["step2"]["specOpts"], "| ws has 规格:", "规格" in d["step2"]["wsText"], "| ws tail:", (d["step2"]["wsText"] or "")[-240:])
print("A4:", {k:d["step4"][k] for k in ("hasReadonly","numForm","numItems")}, "| ws has 请在扫码端完成:", "请在扫码端完成" in d["step4"]["wsText"], "| tail:", d["step4"]["wsText"][-220:])
for k in ("step1","step2","step3"):
    print("P"+k, "| has 实体:", "实体" in (p[k]["wsText"] or ""), "| notes:", p[k].get("physNotes"), "| idx:", [(i,p[k]["wsText"].find(w)) for w in ("实体","物料","打印订单条码页","规格卡","标签")])
