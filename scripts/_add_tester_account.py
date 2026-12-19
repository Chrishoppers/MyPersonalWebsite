import sqlite3, datetime
c = sqlite3.connect('App_Data/mbti.db')
row = c.execute("select PasswordHash from MbtiLocalAccounts where Username='demo'").fetchone()
if not row:
    raise SystemExit('demo account missing')
exists = c.execute("select Id from MbtiLocalAccounts where Username='tester'").fetchone()
if exists:
    print('tester already exists id', exists[0])
else:
    now = datetime.datetime.utcnow().isoformat(sep=' ')
    c.execute("insert into MbtiLocalAccounts (Username, Email, PasswordHash, IsAdmin, IsApproved, IsDeleted, CreatedAtUtc, LastLoginAtUtc) values (?,?,?,?,?,?,?,?)", ('tester', 'tester@eidolon.local', row[0], 0, 1, 0, now, now))
    c.commit()
    print('inserted tester id', c.execute("select Id from MbtiLocalAccounts where Username='tester'").fetchone()[0])
print(c.execute("select Id, Username, Email, IsAdmin, IsApproved from MbtiLocalAccounts").fetchall())
