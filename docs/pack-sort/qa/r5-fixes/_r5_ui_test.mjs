/* R5 真实浏览器验证：显示端 goods 点击确认 + 数字物料自主判箱点击显示条码 */
import { BASE, getPage, ensureAdminLogin, call, getState, sleep, fs } from './e2e-r4-display/lib.mjs';
const SHOTS = 'C:/Users/CSH/Desktop/1/docs/pack-sort/screenshots/';
const page = await getPage(1440, 900);
await ensureAdminLogin(page);
const log = (...a) => console.log('[r5-ui]', ...a);
let pass = 0, fail = 0;
const check = (name, ok, info = '') => { if (ok) { pass++; log('PASS', name, info); } else { fail++; log('FAIL', name, info); } };
async function waitFor(fn, timeout = 12000, step = 220) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeout) {
    try { if (await page.evaluate(fn)) return true; } catch (e) {}
    await sleep(step);
  }
  return false;
}
async function shot(name) {
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
  await sleep(280);
  await page.screenshot({ path: SHOTS + name });
  log('shot', name);
}
async function createSession(diff, mode, tl = 0) {
  const r = await call(page, 'POST', `/PackSort/api/sessions?difficulty=${diff}&materialMode=${mode}&timeLimitMinutes=${tl}`, { difficulty: diff, materialMode: mode, timeLimitMinutes: tl });
  if (r.status !== 200 && r.status !== 201) throw new Error('create failed ' + r.status + ' ' + JSON.stringify(r.data).slice(0, 200));
  const c = r.data;
  const j = await call(page, 'POST', '/PackSort/api/scan/join', { roomCode: c.roomCode, key: c.scannerKey });
  return { c, j };
}
async function act(sid, key, type, rawCode, values) {
  const body = { type, actionId: 'ui-' + Math.random().toString(36).slice(2) };
  if (key) body.key = key;
  if (rawCode) body.rawCode = rawCode;
  if (values) body.values = values;
  const r = await call(page, 'POST', `/PackSort/api/sessions/${sid}/action`, body);
  if (r.status >= 400) throw new Error('action failed ' + r.status + ' ' + JSON.stringify(r.data).slice(0, 300));
  return r.data;
}
function activeOf(st) { return st.orders.find((o) => o.id === st.activeOrderId); }
const gjson = JSON.parse(fs.readFileSync('C:/Users/CSH/Desktop/1/scripts/pack-sort/round4_goods.json', 'utf8'));
const newMap = {}; for (const x of gjson.new) newMap[x.sku] = x.targetSpec;
const PACK_CODE = { poster: 'TUBE', tablet: 'PADDED', poster_roll: 'TUBE', coffee: 'BAG', ssd: 'PADDED', certificates: 'DOC', icecream: 'COOL', ring: 'GIFT', figure: 'LUX', powerstation: 'HAZ' };
function targetSpec(st, order) {
  if (newMap[order.sku]) return newMap[order.sku];
  if (PACK_CODE[order.sku]) return PACK_CODE[order.sku];
  const dims = order.dimsCm.slice().sort((a, b) => a - b);
  for (const s of st.specs) {
    if (s.handling) continue;
    const b = s.dimsCm.slice().sort((a, b) => b - a).reverse();
    if (dims[0] + 1 <= b[0] && dims[1] + 1 <= b[1] && dims[2] + 1 <= b[2] && order.weightKg <= s.maxWeightKg) return s.code;
  }
  return 'MEGA';
}

/* ================= T1：goods 基础 → 点选箱型 / 点击标签 / 数字仍扫码端 ================= */
log('=== T1 goods basic UI ===');
let { c: C, j: J } = await createSession('basic', 'goods', 0);
const sid = C.sessionId, key = C.scannerKey;
await page.goto(BASE + '/PackSort?session=' + sid);
await waitFor(() => document.body.dataset.view === 'playing' && !!document.querySelector('#workspace .ws-panel'));
await sleep(900);
let st = await getState(page, sid);
let ord = activeOf(st);
log('T1 start', 'view=', await page.evaluate(() => document.body.dataset.view), 'stage=', ord.stage);
await shot('r5-goods-01-awaiting-order.png');
check('T1.1 goods initial awaiting_order UI', ord.stage === 'awaiting_order' && (await page.evaluate(() => !!document.querySelector('.stage-order'))), 'stage=' + ord.stage);

let res = await act(sid, key, 'scan', ord.goodsBarcode);
st = res.state || await getState(page, sid); ord = activeOf(st);
const gotSpec = await waitFor(() => {
  const ws = document.querySelector('#workspace .ws-panel');
  return ws && ws.dataset.stage === 'awaiting_spec' && document.querySelectorAll('.stage-spec .spec-opt.is-pickable').length > 0;
}, 9000);
await sleep(500);
check('T1.2 scan goods -> waiting for carton click (not numeric)', gotSpec && ord.stage === 'awaiting_spec', 'stage=' + ord.stage + ' completed=' + st.completedOrders);
const pickInfo = await page.evaluate(() => ({
  opts: [...document.querySelectorAll('.stage-spec .spec-opt.is-pickable')].map((e) => e.getAttribute('data-spec')),
  rec: (document.querySelector('.stage-spec .spec-opt.is-rec') || {}).getAttribute ? document.querySelector('.stage-spec .spec-opt.is-rec').getAttribute('data-spec') : '',
  barcodes: document.querySelectorAll('.stage-spec img').length,
  title: (document.querySelector('.stage-spec .stage-head h3') || {}).innerText,
}));
log('pickInfo', JSON.stringify(pickInfo));
check('T1.3 carton cards clickable, no spec barcode images', pickInfo.opts.length === 8 && pickInfo.barcodes === 0, 'opts=' + pickInfo.opts.join(','));
await shot('r5-goods-02-choose-carton.png');

const target = ord.spec;
const wrong = pickInfo.opts.find((x) => x !== target) || 'XS';
await page.evaluate((code) => { const el = document.querySelector('.stage-spec .spec-opt[data-spec="' + code + '"]'); if (el) el.click(); }, wrong);
await sleep(1300);
st = await getState(page, sid); ord = activeOf(st);
const wrongUi = await page.evaluate(() => ({ stage: (document.querySelector('#workspace .ws-panel') || {}).dataset ? document.querySelector('#workspace .ws-panel').dataset.stage : '', feedback: (document.querySelector('.scan-feedback') || {}).innerText || '', toast: [...document.querySelectorAll('.ps-toast, .toast')].map((e) => e.innerText).join(' | ') }));
log('after wrong pick', JSON.stringify({ wrong, target, wrongScans: st.wrongScans, deducted: st.deducted, stage: ord.stage, ui: wrongUi }));
check('T1.4 clicking wrong carton deducts and keeps awaiting_spec', st.wrongScans === 1 && Math.abs(st.deducted - 2) < 0.01 && ord.stage === 'awaiting_spec', 'deducted=' + st.deducted);
await shot('r5-goods-03-wrong-carton.png');

await page.evaluate((code) => { const el = document.querySelector('.stage-spec .spec-opt[data-spec="' + code + '"]'); if (el) el.click(); }, target);
const gotLabels = await waitFor(() => {
  const ws = document.querySelector('#workspace .ws-panel');
  return ws && ws.dataset.stage === 'awaiting_labels' && document.querySelectorAll('.stage-labels .label-card.is-goods-click').length > 0;
}, 9000);
await sleep(500);
st = await getState(page, sid); ord = activeOf(st);
const labelInfo = await page.evaluate(() => ({
  cards: [...document.querySelectorAll('.stage-labels .label-card.is-goods-click')].map((e) => ({ id: e.getAttribute('data-label-id'), role: e.getAttribute('role'), done: e.classList.contains('is-done'), imgs: e.querySelectorAll('img').length, txt: e.innerText.replace(/\s+/g, ' ').slice(0, 70) })),
  rawInDom: /PSSPEC:|PSLABEL:/.test(document.body.innerHTML),
}));
log('labels', JSON.stringify(labelInfo));
check('T1.5 clicking right carton -> awaiting_labels; labels clickable, no barcode imgs/raw', gotLabels && ord.stage === 'awaiting_labels' && labelInfo.cards.length === ord.labels.length && labelInfo.cards.every((c) => c.role === 'button' && c.imgs === 0) && !labelInfo.rawInDom, 'labels=' + ord.labels.join(','));
await shot('r5-goods-04-labels.png');

const labelIds = ord.labels.slice();
await page.evaluate((id) => { const el = document.querySelector('.stage-labels .label-card[data-label-id="' + id + '"]'); if (el) el.click(); }, labelIds[0]);
await waitFor((id) => { const el = document.querySelector('.stage-labels .label-card[data-label-id="' + id + '"]'); return el && el.classList.contains('is-done'); }, 8000);
st = await getState(page, sid); ord = activeOf(st);
check('T1.6 first label click accepted', ord.acceptedLabels.length === 1 && ord.stage === (labelIds.length === 1 ? (ord.numericFields.length ? 'awaiting_numeric' : 'done') : 'awaiting_labels'), 'accepted=' + ord.acceptedLabels.join(',') + ' stage=' + ord.stage);
await sleep(600);
await shot('r5-goods-05-label-clicked.png');
for (let i = 1; i < labelIds.length; i++) {
  const still = await page.evaluate((id) => !!document.querySelector('.stage-labels .label-card[data-label-id="' + id + '"]'), labelIds[i]);
  if (!still) break;
  await page.evaluate((id) => { const el = document.querySelector('.stage-labels .label-card[data-label-id="' + id + '"]'); if (el) el.click(); }, labelIds[i]);
  await sleep(1300);
}
await sleep(900);
st = await getState(page, sid); ord = activeOf(st);
const afterLabels = await page.evaluate(() => ({ stage: (document.querySelector('#workspace .ws-panel') || {}).dataset ? document.querySelector('#workspace .ws-panel').dataset.stage : '', hasNumeric: !!document.querySelector('.stage-numeric-ro'), inputs: document.querySelectorAll('.stage-numeric-ro input, .stage-numeric-ro textarea, .stage-numeric-ro button').length, nro: [...document.querySelectorAll('.stage-numeric-ro .num-ro-item')].map((e) => e.innerText.replace(/\s+/g, ' ')) }));
log('after labels', JSON.stringify({ accepted: ord.acceptedLabels, stage: ord.stage, numericFields: (ord.numericFields || []).length, ui: afterLabels }));
if (ord.stage === 'awaiting_numeric') {
  check('T1.7 all labels clicked -> awaiting_numeric readonly panel', afterLabels.stage === 'awaiting_numeric' && afterLabels.hasNumeric && afterLabels.inputs === 0, 'inputs=' + afterLabels.inputs);
  await shot('r5-goods-06-numeric-readonly.png');
  const vals = {}; for (const f of ord.numericFields) vals[f.key] = String(f.value);
  const rn = await act(sid, key, 'numeric', null, vals);
  st = rn.state || await getState(page, sid);
  await waitFor(() => { const ws = document.querySelector('#workspace .ws-panel'); return ws && ws.dataset.stage === 'awaiting_order'; }, 9000);
  await sleep(900);
  const nextUi = await page.evaluate(() => ({ stage: (document.querySelector('#workspace .ws-panel') || {}).dataset ? document.querySelector('#workspace .ws-panel').dataset.stage : '', done: document.querySelectorAll('.order-card.is-done, .order-card.is-completed').length, queueDone: (document.querySelector('.orders-count') || {}).innerText }));
  ord = activeOf(st);
  check('T1.8 numeric via scanner -> order completed, next order awaiting_order', st.completedOrders === 1 && ord.stage === 'awaiting_order', 'completed=' + st.completedOrders + ' nextStage=' + ord.stage + ' ui=' + JSON.stringify(nextUi));
  await shot('r5-goods-07-next-order.png');
} else {
  check('T1.7 all labels clicked -> order completed', st.completedOrders === 1, 'stage=' + ord.stage);
}

/* ================= T2：advanced digital 自主判箱 → 点箱型出现规格条码 ================= */
log('=== T2 advanced digital auto-judge UI ===');
({ c: C, j: J } = await createSession('advanced', 'digital', 0));
const sid2 = C.sessionId, key2 = C.scannerKey;
await page.goto(BASE + '/PackSort?session=' + sid2);
await waitFor(() => document.body.dataset.view === 'playing' && !!document.querySelector('#workspace .ws-panel'));
await sleep(900);
let st2 = await getState(page, sid2); let ord2 = activeOf(st2);
await act(sid2, key2, 'scan', 'PSORD:' + ord2.orderNo);
const gotAuto = await waitFor(() => {
  const ws = document.querySelector('#workspace .ws-panel');
  return ws && ws.dataset.stage === 'awaiting_spec' && document.querySelectorAll('.stage-spec-auto .judge-opt.is-pickable').length > 0;
}, 9000);
await sleep(600);
st2 = await getState(page, sid2); ord2 = activeOf(st2);
const seed = ord2.ocrSeed || ord2.ocr || '';
const tgt2 = targetSpec(st2, ord2);
const beforePick = await page.evaluate(() => ({
  opts: [...document.querySelectorAll('.stage-spec-auto .judge-opt.is-pickable')].map((e) => e.getAttribute('data-spec')),
  pickHidden: (document.getElementById('judgePick') || {}).hidden,
  barcodeCards: document.querySelectorAll('#judgePick .judge-barcode-card').length,
  imgs: document.querySelectorAll('.stage-spec-auto img').length,
  waitText: (document.querySelector('#judgeWait') || {}).innerText || '',
}));
log('auto before pick', JSON.stringify({ target: tgt2, ui: beforePick }));
check('T2.1 auto-judge lists cartons clickable, no barcode yet', gotAuto && beforePick.opts.length === 12 && beforePick.pickHidden === true && beforePick.barcodeCards === 0 && beforePick.imgs === 0, 'opts=' + beforePick.opts.length);
await shot('r5-auto-01-before-pick.png');

const wrong2 = beforePick.opts.find((x) => x !== tgt2);
await page.evaluate((code) => { const el = document.querySelector('.stage-spec-auto .judge-opt[data-spec="' + code + '"]'); if (el) el.click(); }, wrong2);
const pickShown = await waitFor(() => {
  const p = document.getElementById('judgePick');
  const img = p && p.querySelector('.judge-barcode-card img');
  return p && p.hidden === false && !!img && img.complete && img.naturalWidth > 0;
}, 8000);
await sleep(400);
st2 = await getState(page, sid2); ord2 = activeOf(st2);
const pickInfo1 = await page.evaluate(() => ({
  picked: [...document.querySelectorAll('.stage-spec-auto .judge-opt.is-picked')].map((e) => e.getAttribute('data-spec')),
  src: (document.querySelector('#judgePick .judge-barcode-card img') || {}).getAttribute ? document.querySelector('#judgePick .judge-barcode-card img').getAttribute('src') : '',
  alt: (document.querySelector('#judgePick .judge-barcode-card img') || {}).alt || '',
  cardText: (document.querySelector('#judgePick .judge-barcode-card') || {}).innerText || '',
  rawInDom: /PSSPEC:/.test(document.body.innerHTML),
  waitText: (document.querySelector('#judgeWait') || {}).innerText || '',
  feedback: (document.querySelector('.scan-feedback:not([hidden])') || {}).innerText || '',
}));
log('after pick wrong2', JSON.stringify({ wrong2, ui: { picked: pickInfo1.picked, src: pickInfo1.src, rawInDom: pickInfo1.rawInDom }, stage: ord2.stage, wrongScans: st2.wrongScans, deducted: st2.deducted }));
check('T2.2 clicking a carton does NOT submit; shows encoded spec barcode for chosen carton', pickShown && pickInfo1.picked.length === 1 && pickInfo1.picked[0] === wrong2 && pickInfo1.src.includes('PSSPEC%3A' + wrong2) && pickInfo1.src.includes('mw=3') && !pickInfo1.rawInDom && st2.wrongScans === 0 && ord2.stage === 'awaiting_spec', 'picked=' + pickInfo1.picked.join(',') + ' src=' + pickInfo1.src);
await shot('r5-auto-02-picked-wrong.png');

await page.evaluate((code) => { const el = document.querySelector('.stage-spec-auto .judge-opt[data-spec="' + code + '"]'); if (el) el.click(); }, tgt2);
let pickShown2 = false;
for (let i = 0; i < 36; i++) {
  const ok = await page.evaluate((code) => {
    const img = document.querySelector('#judgePick .judge-barcode-card img');
    return !!(img && img.complete && img.naturalWidth > 0 && img.getAttribute('src').includes('PSSPEC%3A' + code));
  }, tgt2);
  if (ok) { pickShown2 = true; break; }
  await sleep(240);
}
await sleep(500);
st2 = await getState(page, sid2); ord2 = activeOf(st2);
const pickInfo2 = await page.evaluate(() => ({
  picked: [...document.querySelectorAll('.stage-spec-auto .judge-opt.is-picked')].map((e) => e.getAttribute('data-spec')),
  src: (document.querySelector('#judgePick .judge-barcode-card img') || {}).src || '',
  cardText: (document.querySelector('#judgePick .judge-barcode-card') || {}).innerText || '',
}));
log('after pick target', JSON.stringify({ tgt2, picked: pickInfo2.picked, src: pickInfo2.src, stage: ord2.stage }));
check('T2.3 clicking correct carton updates barcode, still no submit', pickInfo2.picked.length === 1 && pickInfo2.picked[0] === tgt2 && pickInfo2.src.includes('PSSPEC%3A' + tgt2) && ord2.stage === 'awaiting_spec' && st2.wrongScans === 0, '');
await shot('r5-auto-03-picked-correct.png');

const rs = await act(sid2, key2, 'scan', 'PSSPEC:' + tgt2);
st2 = rs.state || await getState(page, sid2); ord2 = activeOf(st2);
const gotLabels2 = await waitFor(() => { const ws = document.querySelector('#workspace .ws-panel'); return ws && ws.dataset.stage === 'awaiting_labels' && !!document.querySelector('.stage-labels'); }, 9000);
await sleep(500);
const after2 = await page.evaluate(() => ({ pickGone: !document.querySelector('#judgePick .judge-barcode-card') || (document.getElementById('judgePick') || {}).hidden, stage: (document.querySelector('#workspace .ws-panel') || {}).dataset ? document.querySelector('#workspace .ws-panel').dataset.stage : '' }));
check('T2.4 scanning the shown barcode confirms carton -> awaiting_labels', gotLabels2 && ord2.stage === 'awaiting_labels' && st2.wrongScans === 0 && after2.pickGone === true, 'stage=' + ord2.stage);
await shot('r5-auto-04-labels.png');

log('=== RESULT pass=' + pass + ' fail=' + fail + ' ===');
fs.writeFileSync('C:/Users/CSH/Desktop/1/scripts/pack-sort/_r5_ui_test.result.json', JSON.stringify({ pass, fail, sid, sid2, target, tgt2, at: new Date().toISOString() }, null, 2));
if (fail > 0) process.exit(1);
