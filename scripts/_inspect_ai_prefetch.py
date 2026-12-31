import sqlite3
c = sqlite3.connect('App_Data/mbti.db')
print('sessions cols:', [r[1] for r in c.execute('pragma table_info(MbtiSessions)')])
print('aiq cols:', [r[1] for r in c.execute('pragma table_info(MbtiAiQuestions)')])
print('sessions', c.execute("select count(*), sum(case when Status='in_progress' and IsVoided=0 then 1 else 0 end) from MbtiSessions").fetchone())
print('aiq rows', c.execute("select count(*) from MbtiAiQuestions").fetchone())
