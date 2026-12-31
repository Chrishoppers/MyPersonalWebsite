import { BASE, getPage, ensureAdminLogin, call, sleep } from './lib.mjs';
const page = await getPage(1440, 900);
await ensureAdminLogin(page);
await sleep(300);
const ov = await call(page, 'GET', '/PackSort/api/overview');
const o = ov.data || {};
console.log('overview status', ov.status, 'active=', o.activeSessionId, o.activeSessionStatus, o.activeSessionDifficulty, o.activeSessionMaterialMode, 'timed=', o.activeSessionTimeLimitMinutes, 'rounds=', (o.history && o.history.recentRounds || []).length, 'totalRounds=', o.totalRounds);
console.log('difficulties:', JSON.stringify((o.difficulties || []).map((d) => ({ code: d.code, itemCount: d.itemCount, timedOrderTarget: d.timedOrderTarget, specCount: (d.specCodes || []).length, labelCount: d.labelCount }))));
if (o.activeSessionId) {
  const sr = await call(page, 'GET', `/PackSort/api/sessions/${o.activeSessionId}/state`);
  const s = sr.data && sr.data.state ? sr.data.state : sr.data;
  console.log('state:', JSON.stringify({ status: s.status, diff: s.difficulty, mat: s.materialMode, tl: s.timeLimitMinutes, isTimed: s.isTimed, timedOut: s.timedOut, deadlineUtc: s.deadlineUtc, remainingSeconds: s.remainingSeconds, totalOrders: s.totalOrders, completedOrders: s.completedOrders, activeOrderId: s.activeOrderId, events: (s.events || []).length, eventsSample: (s.events || []).map((e) => ({ seq: e.seq, type: e.type, title: e.title })) }));
  const ao = (s.orders || []).find((x) => x.id === s.activeOrderId);
  if (ao) console.log('activeOrder:', JSON.stringify({ seq: ao.seq, stage: ao.stage, sku: ao.sku, goodsBarcode: ao.goodsBarcode, goodsBarcodeUrl: ao.goodsBarcodeUrl, barcode: ao.barcode, spec: ao.spec, requiredSpecBarcode: ao.requiredSpecBarcode, labels: ao.labels, numericKind: ao.numericKind, numericFields: (ao.numericFields || []).length, labelDefs: (ao.labelDefs || []).map((l) => ({ id: l.id, rawCode: l.rawCode, hasUrl: !!l.barcodeUrl })) }));
  console.log('orders stages:', JSON.stringify((s.orders || []).slice(0, 5).map((x) => ({ seq: x.seq, stage: x.stage, sku: x.sku, goods: !!x.goodsBarcodeUrl, bc: !!x.barcodeUrl, ordRaw: !!x.rawCode }))));
}
for (const q of ['timeLimit=5&difficulty=all&limit=10', 'timeLimit=10&difficulty=all&limit=10', 'timeLimit=5&difficulty=basic&limit=10']) {
  const r = await call(page, 'GET', '/PackSort/api/leaderboard?' + q);
  console.log('lb', q, '→', r.status, JSON.stringify(r.data).slice(0, 500));
}
// landing selected state
const sel = await page.evaluate(() => ({ diff: (document.querySelector('#difficultyCards .is-selected') || {}).getAttribute && document.querySelector('#difficultyCards .is-selected').getAttribute('data-diff'), mat: (document.querySelector('#materialModeOptions .is-selected') || {}).getAttribute && document.querySelector('#materialModeOptions .is-selected').getAttribute('data-material-mode'), tl: (document.querySelector('#timeLimitOptions .is-selected') || {}).getAttribute && document.querySelector('#timeLimitOptions .is-selected').getAttribute('data-time-limit'), ls: Object.keys(localStorage) }));
console.log('landing selection:', JSON.stringify(sel));
process.exit(0);
