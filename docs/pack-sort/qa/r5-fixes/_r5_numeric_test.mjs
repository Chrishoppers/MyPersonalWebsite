/* R5 goods：找到带数字的订单 → 点选箱型 → 逐张点标签 → 显示端只读数字确认面板截图；数字仍由扫码端提交 */
import { BASE, getPage, ensureAdminLogin, call, getState, sleep, fs } from './e2e-r4-display/lib.mjs';
const SHOTS = 'C:/Users/CSH/Desktop/1/docs/pack-sort/screenshots/';
const page = await getPage(1440, 900);
await ensureAdminLogin(page);
const log = (...a) => console.log('[r5-num]', ...a);
let pass = 0, fail = 0;
const check = (name, ok, info = '') => { if (ok) { pass++; log('PASS', name, info); } else { fail++; log('FAIL', name, info); } };
async function waitFor(fn, timeout = 9000) { const t0 = Date.now(); while (Date.now() - t0 < timeout) { try { if (await page.evaluate(fn)) return true; } catch (e) {} await sleep(200); } return false; }
async function act(sid, key, type, rawCode, values) {
  const body = { type, actionId: 'num-' + Math.random().toString(36).slice(2) };
  if (key) body.key = key; if (rawCode) body.rawCode = rawCode; if (values) body.values = values;
  const r = await call(page, 'POST', `/PackSort/api/sessions/${sid}/action`, body);
  if (r.status >= 400) throw new Error('action ' + r.status + ' ' + JSON.stringify(r.data).slice(0, 200));
  return r.data;
}
const activeOf = (st) => st.orders.find((o) => o.id === st.activeOrderId);
const c = (await call(page, 'POST', '/PackSort/api/sessions?difficulty=basic&materialMode=goods&timeLimitMinutes=0', { difficulty: 'basic', materialMode: 'goods', timeLimitMinutes: 0 })).data;
const sid = c.sessionId, key = c.scannerKey;
await call(page, 'POST', '/PackSort/api/scan/join', { roomCode: c.roomCode, key: c.scannerKey });
await page.goto(BASE + '/PackSort?session=' + sid);
await waitFor(() => document.body.dataset.view === 'playing' && !!document.querySelector('#workspace .ws-panel'));
await sleep(800);
let st = await getState(page, sid);
let shotDone = false, numericSeen = false;
for (let round = 0; round < 4; round++) {
  let ord = activeOf(st);
  log('round', round, 'order', ord.orderNo, 'sku', ord.sku, 'numericFields', (ord.numericFields || []).length, 'stage', ord.stage);
  if (ord.stage !== 'awaiting_order') break;
  await act(sid, key, 'scan', ord.goodsBarcode);
  const specOk = await waitFor(() => { const ws = document.querySelector('#workspace .ws-panel'); return ws && ws.dataset.stage === 'awaiting_spec' && document.querySelectorAll('.stage-spec .spec-opt.is-pickable').length > 0; });
  await sleep(450);
  const target = ord.spec;
  await page.evaluate((code) => { const el = document.querySelector('.stage-spec .spec-opt[data-spec="' + code + '"]'); if (el) el.click(); }, target);
  const labelsOk = await waitFor(() => { const ws = document.querySelector('#workspace .ws-panel'); return ws && ws.dataset.stage === 'awaiting_labels' && document.querySelectorAll('.stage-labels .label-card.is-goods-click').length > 0; });
  await sleep(400);
  check('order ' + (round + 1) + ' goods spec click -> labels', specOk && labelsOk && target, 'target=' + target);
  if (!labelsOk) break;
  const labels = (activeOf(await getState(page, sid)).labels || []).slice();
  for (const id of labels) {
    const present = await page.evaluate((lid) => !!document.querySelector('.stage-labels .label-card[data-label-id="' + lid + '"]'), id);
    if (!present) break;
    await page.evaluate((lid) => { const el = document.querySelector('.stage-labels .label-card[data-label-id="' + lid + '"]'); if (el) el.click(); }, id);
    await sleep(1250);
  }
  await sleep(850);
  st = await getState(page, sid); ord = activeOf(st);
  const ui = await page.evaluate(() => {
    const ws = document.querySelector('#workspace .ws-panel');
    const nr = document.querySelector('.stage-numeric-ro');
    return {
      stage: ws ? ws.dataset.stage : '',
      hasNumeric: !!nr,
      inputs: nr ? nr.querySelectorAll('input, textarea, button').length : -1,
      items: [...document.querySelectorAll('.stage-numeric-ro .num-ro-item, .stage-numeric-ro .nro-item, .stage-numeric-ro [data-num-key]')].map((e) => ({ key: e.getAttribute('data-num-key'), text: e.innerText.replace(/\s+/g, ' ').trim() })),
      text: nr ? nr.innerText.replace(/\s+/g, ' ').slice(0, 260) : '',
      rawInWorkspace: /PSSPEC:|PSNUM:|PSSKU:/.test((document.getElementById('workspace') || {}).innerText || ''),
      scanWaitVisible: !!document.querySelector('.stage-numeric-ro .nro-wait, .stage-numeric-ro .num-wait'),
      activeOrderNotes: [...document.querySelectorAll('.stage-numeric-ro .num-ro-value, .stage-numeric-ro .nro-val, .stage-numeric-ro strong')].map((e) => e.innerText.trim()).slice(0, 8),
    };
  });
  log('after labels', JSON.stringify({ stage: ord.stage, completed: st.completedOrders, numericFields: (ord.numericFields || []).length, ui }));
  if (ord.stage === 'awaiting_numeric') {
    numericSeen = true;
    check('display numeric stage is READ-ONLY (no input/button), no raw codes in workspace', ui.stage === 'awaiting_numeric' && ui.hasNumeric && ui.inputs === 0 && !ui.rawInWorkspace, 'inputs=' + ui.inputs);
    await page.evaluate(() => window.scrollTo(0, 0)); await sleep(350);
    await page.screenshot({ path: SHOTS + 'r5-goods-06-numeric-readonly.png' });
    log('shot r5-goods-06-numeric-readonly.png');
    const vals = {}; for (const f of ord.numericFields) vals[f.key] = String(f.value);
    await act(sid, key, 'numeric', null, vals);
    await waitFor(() => { const ws = document.querySelector('#workspace .ws-panel'); return ws && ws.dataset.stage === 'awaiting_order'; });
    await sleep(1000);
    st = await getState(page, sid);
    check('scanner numeric submit completes order and advances', st.completedOrders === round + 1 && activeOf(st).stage === 'awaiting_order', 'completed=' + st.completedOrders);
    await page.evaluate(() => window.scrollTo(0, 0)); await sleep(350);
    await page.screenshot({ path: SHOTS + 'r5-goods-07-next-order.png' });
    log('shot r5-goods-07-next-order.png');
    break;
  } else if (ord.stage === 'awaiting_order') {
    log('order completed without numeric -> next order');
  } else {
    log('unexpected stage', ord.stage); break;
  }
}
log('=== NUMERIC RESULT pass=' + pass + ' fail=' + fail + ' numericSeen=' + numericSeen + ' ===');
fs.writeFileSync('C:/Users/CSH/Desktop/1/scripts/pack-sort/_r5_numeric_test.result.json', JSON.stringify({ pass, fail, numericSeen, sid, at: new Date().toISOString() }, null, 2));
if (fail > 0 || !numericSeen) process.exit(1);
