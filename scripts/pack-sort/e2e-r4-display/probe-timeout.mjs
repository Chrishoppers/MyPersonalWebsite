/* Watch the pre-existing active goods timed session run its countdown to 0 and auto-refresh into Finished (timedOut). Read-only. */
import { BASE, getPage, ensureAdminLogin, call, getState, sleep, waitUi, waitImages, audit, auditLayout, readFinish, readUi, viewShot, scrollTo, scrollTop } from './lib.mjs';
const page = await getPage(1440, 900);
await ensureAdminLogin(page);
const ov = (await call(page, 'GET', '/PackSort/api/overview')).data || {};
const sid = process.argv[2] || 'b87a0ce273eb475598af47a38a0fc9ed';
console.log('active before:', ov.activeSessionId, ov.activeSessionStatus, ov.activeSessionTimeLimitMinutes);
const s0 = await getState(page, sid);
console.log('state before nav:', JSON.stringify({ status: s0.status, timedOut: s0.timedOut, remaining: s0.remainingSeconds, deadlineUtc: s0.deadlineUtc, total: s0.totalOrders, completed: s0.completedOrders, events: (s0.events || []).length }));
await page.goto(BASE + '/PackSort?session=' + sid);
await sleep(900);
const samples = [];
for (let i = 0; i < 100; i++) {
  const r = await page.evaluate(() => {
    const q = (s) => document.querySelector(s);
    const playing = q('#view-playing') && !q('#view-playing').hidden;
    const finished = q('#view-finished') && !q('#view-finished').hidden;
    return { playing: !!playing, finished: !!finished, timer: q('#statTimer') ? q('#statTimer').innerText.trim() : null, timerLabel: q('#statTimerLabel') ? q('#statTimerLabel').innerText.trim() : null, urgent: q('#view-playing .stat-timer') ? q('#view-playing .stat-timer').className : null, badge: q('#shiftTimedBadge') && !q('#shiftTimedBadge').hidden ? q('#shiftTimedBadge').innerText.trim() : null };
  });
  samples.push({ t: new Date().toISOString().slice(11, 19), ...r });
  if (r.finished) break;
  await sleep(700);
}
console.log('countdown samples:', JSON.stringify(samples.filter((x, i) => i === 0 || i === samples.length - 1 || x.timer !== samples[Math.max(0, i - 1)].timer || x.finished)));
if (samples.some((x) => x.urgent && /is-urgent/.test(x.urgent))) console.log('urgent class observed');
const f = await page.evaluate(() => { const q = (s) => document.querySelector(s); const t = (s) => { const e = q(s); return e ? e.innerText.replace(/\s+/g, ' ').trim() : null; }; return { view: ['landing', 'lobby', 'playing', 'finished'].find((v) => q('#view-' + v) && !q('#view-' + v).hidden), timer: t('#statTimer'), timerLabel: t('#statTimerLabel') }; });
console.log('after loop:', JSON.stringify(f));
if (f.view === 'finished') {
  await sleep(2500); await waitImages(page);
  const fin = await readFinish(page); const a = await audit(page); const la = await auditLayout(page, 'finished-timeout-1440');
  console.log('FINISH:', JSON.stringify({ headline: fin.headline, sub: fin.sub, badge: fin.badge, timedBadge: fin.timedBadge, lb: fin.lb, kpis: fin.kpis, money: fin.money, orders: fin.orders.slice(0, 4), orderCount: fin.orders.length, ledger: fin.ledger.slice(0, 5), buttons: fin.buttons, badImgs: fin.badImgs }));
  console.log('audit:', JSON.stringify(a));
  console.log('layout overflow:', la.overflowCount, JSON.stringify(la.overflow), 'docW', la.docW, 'innerW', la.innerW);
  await scrollTop(page); await viewShot(page, 'probe-timed-finished-top-1440.png');
  await scrollTo(page, '#finishLbPanel', 'start', -70); await viewShot(page, 'probe-timed-finished-lb-1440.png');
  await scrollTo(page, '#finishOrderList', 'start', -150); await viewShot(page, 'probe-timed-finished-orders-1440.png');
  const st = await call(page, 'GET', `/PackSort/api/sessions/${sid}/state`);
  const sd = st.data && st.data.state ? st.data.state : st.data;
  console.log('state after:', JSON.stringify({ status: sd.status, timedOut: sd.timedOut, completed: sd.completedOrders, total: sd.totalOrders, net: sd.net, expired: (sd.orders || []).filter((o) => o.status === 'Expired' || o.stage === 'expired').length, orderStatuses: [...new Set((sd.orders || []).map((o) => o.status))], eventsTail: (sd.events || []).slice(-4).map((e) => ({ seq: e.seq, type: e.type, title: e.title, message: e.message })) }));
}
process.exit(0);
