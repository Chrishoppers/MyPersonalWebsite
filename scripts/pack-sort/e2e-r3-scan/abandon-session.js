// Abandon one of our own PackSort sessions using the admin login (real form + antiforgery).
// Usage: node abandon-session.js <sessionId> [baseUrl]
const BASE = process.argv[3] || 'http://127.0.0.1:5088';
const SID = process.argv[2];
if (!SID) { console.error('usage: node abandon-session.js <sessionId> [baseUrl]'); process.exit(2); }

async function main() {
  const cookies = [];
  const store = (res) => {
    let list = [];
    try { list = res.headers.getSetCookie ? res.headers.getSetCookie() : []; } catch (e) { list = []; }
    for (const c of list) {
      const pair = c.split(';')[0]; const i = pair.indexOf('='); if (i < 0) continue;
      const n = pair.slice(0, i).trim(), v = pair.slice(i + 1);
      const idx = cookies.findIndex((x) => x.n === n);
      if (idx >= 0) cookies[idx].v = v; else cookies.push({ n, v });
    }
  };
  const cookieHeader = () => cookies.map((c) => c.n + '=' + c.v).join('; ');
  let r = await fetch(BASE + '/Auth/Login');
  store(r); const html = await r.text();
  const m = html.match(/name="__RequestVerificationToken"[^>]*value="([^"]+)"/) || html.match(/value="([^"]+)"[^>]*name="__RequestVerificationToken"/);
  if (!m) throw new Error('antiforgery token not found');
  const body = new URLSearchParams({ username: 'admin', password: 'admin123456', returnUrl: '/PackSort', __RequestVerificationToken: m[1] });
  r = await fetch(BASE + '/Auth/Login', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'Cookie': cookieHeader() }, body: body.toString(), redirect: 'manual' });
  store(r);
  if (r.status >= 400) throw new Error('login failed HTTP ' + r.status);
  r = await fetch(BASE + `/PackSort/api/sessions/${encodeURIComponent(SID)}/abandon`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'Cookie': cookieHeader() }, body: '{}' });
  const text = await r.text();
  console.log('ABANDON HTTP ' + r.status + ' ' + text.slice(0, 400));
  try {
    const ov = await (await fetch(BASE + '/PackSort/api/overview', { headers: { 'Cookie': cookieHeader() } })).json();
    console.log('OVERVIEW activeSessionId=' + (ov.activeSessionId || '') + ' activeSessionStatus=' + (ov.activeSessionStatus || ''));
  } catch (e) { console.log('overview check skipped: ' + e.message); }
}
main().catch((e) => { console.error('ABANDON_ERROR ' + (e && e.message || e)); process.exit(1); });
