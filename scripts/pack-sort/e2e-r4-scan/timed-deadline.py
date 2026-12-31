# -*- coding: utf-8 -*-
"""R4 scan E2E helper: move a timed PackSort session's DeadlineUtc in App_Data/packsort.db (SQLite).

Usage (PYTHONUTF8=1):
  python timed-deadline.py set <sessionId> <secondsFromNow>
      -> DeadlineUtc = now + secondsFromNow (negative = past). Backend adopts an earlier DB
         deadline on the next state read (EnsureTimedDeadlinesLocked), so this lets the scan
         page observe a REAL natural countdown reaching zero without waiting 5 minutes.
  python timed-deadline.py show <sessionId>
"""
import os
import sqlite3
import sys
from datetime import datetime, timedelta, timezone

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))))
DB = os.path.join(ROOT, "App_Data", "packsort.db")


def main():
    cmd = sys.argv[1] if len(sys.argv) > 1 else "show"
    sid = sys.argv[2]
    c = sqlite3.connect(DB, timeout=10)
    if cmd == "set":
        secs = float(sys.argv[3]) if len(sys.argv) > 3 else 9.0
        target = (datetime.now(timezone.utc) + timedelta(seconds=secs)).strftime("%Y-%m-%d %H:%M:%S.%f")
        cur = c.execute("update PackSortSessions set DeadlineUtc = ? where Id = ?", (target, sid))
        c.commit()
        print(f"updated rows={cur.rowcount} session={sid} DeadlineUtc={target} (now{'+' if secs >= 0 else ''}{secs}s)")
        return
    if cmd == "show":
        for r in c.execute("select Id,Status,TimeLimitMinutes,TimedOut,DeadlineUtc,FinishedAtUtc,CompletedOrders,TotalOrders from PackSortSessions where Id = ?", (sid,)):
            print(r)
        return
    print("unknown command", cmd)


if __name__ == "__main__":
    main()
