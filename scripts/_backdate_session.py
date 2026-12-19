# -*- coding: utf-8 -*-
import sqlite3, sys
from pathlib import Path
from datetime import datetime, timedelta, timezone

pid = sys.argv[1]
minutes = int(sys.argv[2]) if len(sys.argv) > 2 else 61
db = Path(__file__).resolve().parent.parent / 'App_Data' / 'mbti.db'
t = (datetime.now(timezone.utc).replace(tzinfo=None) - timedelta(minutes=minutes)).strftime('%Y-%m-%d %H:%M:%S.%f')
c = sqlite3.connect(str(db))
c.execute('UPDATE MbtiSessions SET StartedAtUtc=? WHERE PublicId=?', (t, pid))
c.commit()
print('backdated', pid, 'to', t, 'rows', c.total_changes)
