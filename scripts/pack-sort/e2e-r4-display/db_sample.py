# -*- coding: utf-8 -*-
"""Read-only: show recent timed sessions' deadline-related columns + a few latest sessions."""
import os, sqlite3, sys
ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))))
DB = os.path.join(ROOT, "App_Data", "packsort.db")
c = sqlite3.connect(DB, timeout=15)
c.row_factory = sqlite3.Row
print("== recent timed sessions ==")
for r in c.execute("select Id,Status,Difficulty,MaterialMode,TimeLimitMinutes,TimedOut,DeadlineUtc,FinishedAtUtc,CreatedAtUtc from PackSortSessions where TimeLimitMinutes>0 order by CreatedAtUtc desc limit 4"):
    print(dict(r))
print("== latest sessions ==")
for r in c.execute("select Id,Status,Difficulty,MaterialMode,TimeLimitMinutes,TimedOut,DeadlineUtc,FinishedAtUtc from PackSortSessions order by CreatedAtUtc desc limit 8"):
    print({k: (str(r[k])[:26] if k in ('Id',) else r[k]) for k in r.keys()})
