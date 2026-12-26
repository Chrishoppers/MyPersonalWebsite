import sqlite3
c = sqlite3.connect('PersonalSite.db')
print('TABLES', [r[0] for r in c.execute("select name from sqlite_master where type='table' order by name")])
print('USERSCOLS', [r[1] for r in c.execute('pragma table_info(Users)')])
print('USERS', list(c.execute('select Id,Username,Email,IsAdmin,IsRestricted from Users limit 20')))
print('NOTIFCOLS', [r[1] for r in c.execute('pragma table_info(Notifications)')])
print('NOTIFS', list(c.execute('select Id,UserId,Title,IsRead,CreatedAt from Notifications order by Id desc limit 12')))
