/* Probe: can demo/demo123456 login and play advanced/master in the current (new) DB? Uses an isolated task space. */
import { BASE, sleep, call } from './lib.mjs';
const out = {};
const task = await useTaskSpace('pack-sort-r3-demo');
const page = task.page('p1');
await page.goto(BASE + '/PackSort');
await sleep(1000);
out.path0 = await page.evaluate(() => location.pathname);
if ((out.path0 || '').indexOf('/Auth/Login') >= 0) {
  await page.evaluate(() => {
    const u = document.querySelector('input[name="username"], input[name="Username"], #loginUser, #Username, input[name="userName"]');
    const p = document.querySelector('input[type="password"]');
    const set = (el, v) => { el.value = v; el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); };
    if (u) set(u, 'demo'); if (p) set(p, 'demo123456');
    const f = (u && u.form) || document.querySelector('form'); if (f) f.submit();
  });
  await sleep(1500);
  await page.goto(BASE + '/PackSort');
  await sleep(1200);
}
out.path = await page.evaluate(() => location.pathname);
out.who = await page.evaluate(() => (document.querySelector('.user-chip, .topbar-user, .user-name, .uname, #psUser') || {}).innerText || null);
const ov = await call(page, 'GET', '/PackSort/api/overview');
out.ovStatus = ov.status;
if (ov.data) {
  out.diffs = (ov.data.difficulties || []).map((d) => ({ code: d.code, unlocked: d.unlocked, completed: d.completed }));
  out.active = { id: ov.data.activeSessionId, status: ov.data.activeSessionStatus, diff: ov.data.activeSessionDifficulty };
  out.recent = (ov.data.recentRounds || []).length;
  out.totalNet = ov.data.totalNet;
}
console.log(JSON.stringify(out, null, 1));
process.exit(0);
