# -*- coding: utf-8 -*-
import sqlite3, sys
from pathlib import Path
ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / 'scripts'))
import test_mbti_e2e as e2e
e2e.BASE = 'http://127.0.0.1:5088'
c = sqlite3.connect('App_Data/mbti.db')
ids = [r[0] for r in c.execute("select PublicId from MbtiSessions where Status='in_progress' or IsVoided=1")]
c.close()
print('cleanup candidates', ids)
admin = e2e.Client('admin')
admin.login('admin', 'admin123456', '/Admin/Mbti')
for pid in ids:
    try:
        r = admin.api('DELETE', f'/api/mbti/admin/session/{pid}')
        print('deleted', pid, r.get('success'), r.get('message'))
    except Exception as e:
        print('ERR', pid, e)
c = sqlite3.connect('App_Data/mbti.db')
print('tester base before reset', c.execute("select Id,PublicId,AiUnlockExpiresAt,AiUnlockUsedByPublicId,AiUnlockUsedAtUtc from MbtiSessions where UserId=3").fetchall())
c.execute("UPDATE MbtiSessions SET AiUnlockUsedByPublicId=NULL, AiUnlockUsedAtUtc=NULL WHERE UserId=3 AND Mode='standard' AND Status='completed'")
c.commit()
print('remaining', c.execute('select count(*), sum(case when IsVoided=1 then 1 else 0 end) from MbtiSessions').fetchone())
print('tester base', c.execute("select Id,PublicId,Status,AiUnlockExpiresAt,AiUnlockUsedByPublicId from MbtiSessions where UserId=3").fetchall())
