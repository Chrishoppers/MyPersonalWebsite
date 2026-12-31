/* R5 重连修复真实浏览器回归：saved restore / 进行中刷新 / 超时结算 / 重新扫码连接 / 裸入口 / 新链接加入 */
import { BASE, getPage, ensureAdminLogin, call, getState, sleep, fs } from './e2e-r4-display/lib.mjs';
import { execFileSync } from 'node:child_process';
const PY = 'C:\\Users\\CSH\\.dsh\\dsh-runtimes\\dsh-primary-runtime\\dependencies\\python\\python.exe';
const DB = 'C:\\Users\\CSH\\Desktop\\1\\App_Data\\packsort.db';
const STORE = 'packflow.scan.session.v1';
const page = await getPage(390, 844);
await ensureAdminLogin(page);
const log = (...a) => console.log('[r5-recon]', ...a);
let pass = 0, fail = 0;
const check = (name, ok, info = '') => { if (ok) { pass++; log('PASS', name, info); } else { fail++; log('FAIL', name, info); } };
async function waitView(name, timeout = 10000) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeout) {
    try { const v = await page.evaluate(() => document.body.dataset.view); if (v === name) return true; } catch (e) {}
    await sleep(180);
  }
  return false;
}
const info = () => page.evaluate((k) => {
  let saved = null; try { saved = JSON.parse(sessionStorage.getItem(k) || 'null'); } catch (e) {}
  const el = (id) => document.getElementById(id);
  return {
    view: document.body.dataset.view,
    path: location.pathname + location.search,
    saved,
    link: el('linkInput') ? el('linkInput').value : null,
    room: el('roomInput') ? el('roomInput').value : null,
    key: el('keyInput') ? el('keyInput').value : null,
    viewConnectHidden: el('viewConnect') ? el('viewConnect').hidden : null,
    viewJobHidden: el('viewJob') ? el('viewJob').hidden : null,
    viewFinishHidden: el('viewFinish') ? el('viewFinish').hidden : null,
    finishTitle: (el('finishTitle') || {}).innerText || '',
    fbTitle: (el('fbTitle') || {}).innerText || '',
    fbMsg: (el('fbMsg') || {}).innerText || '',
    activeTab: [...document.querySelectorAll('[role="tab"][aria-selected="true"], .seg-btn.is-active, .tab.is-active')].map((e) => e.innerText.trim()).slice(0, 3),
  };
}, STORE);
async function create(diff, mode, tl) {
  const r = await call(page, 'POST', `/PackSort/api/sessions?difficulty=${diff}&materialMode=${mode}&timeLimitMinutes=${tl}`, { difficulty: diff, materialMode: mode, timeLimitMinutes: tl });
  if (r.status >= 400) throw new Error('create ' + r.status + ' ' + JSON.stringify(r.data).slice(0, 200));
  return r.data;
}
async function join(S) { const j = await call(page, 'POST', '/PackSort/api/scan/join', { roomCode: S.roomCode, key: S.scannerKey }); if (j.status >= 400) throw new Error('join ' + j.status); return j.data; }

/* 1) R: 进行中打开 → saved；刷新 → 仍重连同一局 */
const R = await create('basic', 'goods', 5);
await join(R);
await page.goto(BASE + R.scanPath);
let ok = await waitView('job');
await sleep(600);
let a = await info();
log('R active first open', JSON.stringify({ view: a.view, path: a.path, saved: a.saved && a.saved.sessionId, room: a.room }));
check('C1 active scan link opens job and saves session', ok && a.view === 'job' && a.saved && a.saved.sessionId === R.sessionId, 'view=' + a.view);

await page.goto(BASE + R.scanPath);
ok = await waitView('job');
await sleep(700);
a = await info();
check('C2 active refresh with room+key rejoins same session', ok && a.view === 'job' && a.path.includes(R.roomCode) && a.path.includes('k=') && a.saved && a.saved.sessionId === R.sessionId, 'path=' + a.path);

/* 2) 模拟超时结算：改 deadline → 页面进入 finish → saved 必须被清 */
const py = ['import sqlite3,sys', 'c=sqlite3.connect(r"' + DB + '")', "c.execute(\"UPDATE PackSortSessions SET DeadlineUtc=datetime('now','start of day') WHERE Id=?\", (sys.argv[1],))", 'c.commit()'].join('; ');
execFileSync(PY, ['-c', py, R.sessionId], { encoding: 'utf8' });
await getState(page, R.sessionId);
ok = await waitView('finish', 12000);
await sleep(900);
a = await info();
log('R after timeout', JSON.stringify({ view: a.view, saved: a.saved, path: a.path, hidden: [a.viewConnectHidden, a.viewJobHidden, a.viewFinishHidden], title: a.finishTitle }));
check('C3 timeout -> finish view; saved session cleared on finish', ok && a.view === 'finish' && !a.saved, 'saved=' + JSON.stringify(a.saved));

/* 3) 点「重新扫码连接」→ connect，URL 规范、输入清空、无 saved */
const btn = await page.evaluate(() => { const b = document.getElementById('btnFinishReconnect'); if (!b) return false; b.click(); return true; });
await sleep(1100);
a = await info();
log('after btnFinishReconnect', JSON.stringify({ view: a.view, path: a.path, link: a.link, room: a.room, key: a.key, saved: a.saved, hidden: [a.viewConnectHidden, a.viewJobHidden, a.viewFinishHidden] }));
check('C4 重新扫码连接 resets to canonical connect view', btn && a.view === 'connect' && a.path === '/PackSort/Scan' && a.link === '' && a.room === '' && a.key === '' && !a.saved && a.viewConnectHidden === false, 'path=' + a.path);
await page.screenshot({ path: 'C:/Users/CSH/Desktop/1/docs/pack-sort/screenshots/r5-reconnect-connect.png' });

/* 4) 裸入口（扫码端入口 / 刷新 connect）不再自动恢复旧局 */
await page.goto(BASE + '/PackSort/Scan');
await sleep(2200);
a = await info();
log('bare /PackSort/Scan after old finished', JSON.stringify({ view: a.view, path: a.path, saved: a.saved, link: a.link, room: a.room, key: a.key }));
check('C5 bare /PackSort/Scan does NOT restore old finished session', a.view === 'connect' && a.path === '/PackSort/Scan' && !a.saved && a.link === '' && a.room === '' && a.key === '', 'view=' + a.view);

/* 5) 手动粘贴新局链接 → 加入新局；saved 写新局；成功后无旧局残留 */
const R2 = await create('basic', 'digital', 0);
await page.evaluate((url) => { const el = document.getElementById('linkInput'); el.value = url; el.dispatchEvent(new Event('input', { bubbles: true })); }, R2.scanUrl);
await sleep(300);
await page.evaluate(() => document.getElementById('btnConnectManual').click());
ok = await waitView('job', 10000);
await sleep(700);
a = await info();
log('R2 after manual new link', JSON.stringify({ view: a.view, path: a.path, saved: a.saved && a.saved.sessionId, expected: R2.sessionId }));
check('C6 pasting a fresh scan link connects to the NEW session (not old)', ok && a.view === 'job' && a.path.includes(R2.roomCode) && a.saved && a.saved.sessionId === R2.sessionId && R2.sessionId !== R.sessionId, 'view=' + a.view + ' saved=' + (a.saved && a.saved.sessionId));
await sleep(1200);
await page.screenshot({ path: 'C:/Users/CSH/Desktop/1/docs/pack-sort/screenshots/r5-reconnect-new-session.png' });

/* 6) 新局直接打开旧局链接（Finished）→ 只显示旧结算、不得覆盖 saved 为新局之外的旧局；saved 应仍为 R2 */
await page.goto(BASE + R.scanPath);
await sleep(2500);
a = await info();
log('open old finished link', JSON.stringify({ view: a.view, path: a.path, saved: a.saved && a.saved.sessionId, r2: R2.sessionId, r: R.sessionId }));
check('C7 opening old finished link shows old finish without re-saving old session', a.view === 'finish' && a.saved === null, 'saved=' + JSON.stringify(a.saved));

log('=== RECONNECT RESULT pass=' + pass + ' fail=' + fail + ' ===');
fs.writeFileSync('C:/Users/CSH/Desktop/1/scripts/pack-sort/_r5_reconnect_test.result.json', JSON.stringify({ pass, fail, R: R.sessionId, R2: R2.sessionId, at: new Date().toISOString() }, null, 2));
if (fail > 0) process.exit(1);
