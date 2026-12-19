import sqlite3
c = sqlite3.connect('App_Data/mbti.db')
print('sessions by user', c.execute('select UserId, count(*) from MbtiSessions group by UserId').fetchall())
print('sessions', c.execute('select PublicId, UserId, Username, Mode, Status, IsVoided, CompletedAt, TerminatedAt from MbtiSessions order by Id').fetchall())
print('ailogs', c.execute('select count(*) from MbtiAiLogs').fetchone())
print('local accounts', c.execute('select Id, Username, Email, IsAdmin from MbtiLocalAccounts').fetchall())
print('titles', c.execute('select UserId, Title, IsEquipped from MbtiUserTitles order by Id').fetchall())
print('notifications', c.execute('select count(*) from Notifications').fetchone())
