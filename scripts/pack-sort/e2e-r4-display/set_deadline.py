# -*- coding: utf-8 -*-
"""R4 display E2E helper: move a timed session's DeadlineUtc in App_Data/packsort.db.

Usage:  python set_deadline.py <sessionId> <offsetSeconds>
        offsetSeconds > 0 : DeadlineUtc = now(UTC) + offset  (accelerate a 5/10-minute round to a short real countdown)
        offsetSeconds < 0 : DeadlineUtc = now(UTC) - |offset|  (already expired)

This mirrors time passing (the backend lazily settles on the next state read). It does NOT touch any other column.
"""
import os
import sqlite3
import sys
from datetime import datetime, timedelta, timezone

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))))
DB = os.path.join(ROOT, "App_Data", "packsort.db")

sid = sys.argv[1]
off = float(sys.argv[2]) if len(sys.argv) > 2 else 12.0
target = (datetime.now(timezone.utc) + timedelta(seconds=off)).strftime("%Y-%m-%d %H:%M:%S.%f")
c = sqlite3.connect(DB, timeout=15)
cur = c.execute("update PackSortSessions set DeadlineUtc = ? where Id = ?", (target, sid))
c.commit()
print("updated rows=%d session=%s DeadlineUtc=%s (now%+gs)" % (cur.rowcount, sid, target, off))
