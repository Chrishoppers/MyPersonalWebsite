import sqlite3, json, sys
sys.stdout.reconfigure(encoding="utf-8")
c = sqlite3.connect(r"C:\Users\CSH\Desktop\1\App_Data\packsort.db")
c.row_factory = sqlite3.Row
row = c.execute("select * from PackSortSessions where Id=?", ("2e3d2aed5da2488c9076ccd792fad5bc",)).fetchone()
if not row:
    print("missing")
    sys.exit()
print("COLS:", [k for k in row.keys() if "Incident" in k or "Clean" in k or "Event" in k or "Material" in k or "Streak" in k or "Ai" in k or "Plan" in k])
for k in ["Status", "Difficulty", "MaterialMode", "CompletedOrders", "TotalOrders", "Revision", "EventBonus", "EventCount", "Earned", "Deducted", "Net"]:
    print(k, "=", row[k] if k in row.keys() else "<no col>")
orders = json.loads(row["OrdersJson"])
for o in orders:
    print("ORDER", o.get("Seq"), o.get("Sku"), "status=", o.get("Status"), "stage=", o.get("Stage"), "spec=", o.get("Spec"), "labels=", o.get("Labels"), "accepted=", o.get("AcceptedLabels"), "penalty=", o.get("PenaltyCount"), "num=", [(f.get("Key"), f.get("Value")) for f in (o.get("NumericFields") or [])])
ev = json.loads(row["EventsJson"] or "[]")
print("EVENTS", len(ev))
for e in ev[-18:]:
    print(" ", e.get("Seq"), e.get("Type"), e.get("Kind"), e.get("Outcome"), e.get("Title"), "|", e.get("Message"), "|", e.get("Amount"))
for k in row.keys():
    if "Incident" in k or "Plan" in k or "Clean" in k:
        v = row[k]
        print("EXTRA", k, "=", (v[:300] + "...") if isinstance(v, str) and len(v) > 300 else v)
