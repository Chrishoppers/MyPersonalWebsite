/* Probe: inspect live goods-mode state shapes (orders/events/numeric/voice) on the real 5088 backend. Creates goods+5min+basic, plays a few orders, abandons. */
import { BASE, sleep, call, getState, getOverview, waitUi, armCreateCapture, ensureAdminLogin, getPage } from './lib.mjs';
import { installVoiceProbe, voiceSnap, selectLanding } from './r4help.mjs';

const page = await getPage(1440, 900);
await ensureAdminLogin(page);
await page.goto(BASE + '/PackSort');
await waitUi(page, () => { const e = document.querySelector('#view-landing'); return e && !e.hidden; }, undefined, 12000);
await sleep(700);

/* abandon any leftover active session first (only Play/Pending states). */
const ov0 = await getOverview(page);
console.log('OVERVIEW active before:', JSON.stringify(ov0 && ov0.activeSessionId), 'state=', ov0 && ov0.activeSession && ov0.activeSession.status);

await installVoiceProbe(page);
await armCreateCapture(page);
await selectLanding(page, { mode: 'goods', diff: 'basic', tl: 5 });
await page.evaluate(() => document.querySelector('#btnStart').click());
let created = null;
for (let i = 0; i < 50; i++) {
  await sleep(240);
  const arr = await page.evaluate(() => (window.__r4create || []).map((c) => ({ body: c.body, url: c.url, json: c.json })));
  if (arr.length) { created = arr[arr.length - 1]; break; }
}
if (!created) { console.log('NO CREATE CAPTURE'); await page.close(); process.exit(1); }
const j = created.json || {};
const sid = j.sessionId; const key = j.scannerKey; const room = j.roomCode;
console.log('CREATE body:', created.body);
console.log('CREATE keys:', Object.keys(j).join(','));
console.log('state keys:', Object.keys(j.state || {}).join(','));
console.log('state summary:', JSON.stringify({ id: j.state.id, status: j.state.status, diff: j.state.difficulty, materialMode: j.state.materialMode, timeLimitMinutes: j.state.timeLimitMinutes, isTimed: j.state.isTimed, timedOut: j.state.timedOut, deadlineUtc: j.state.deadlineUtc, remainingSeconds: j.state.remainingSeconds, totalOrders: j.state.totalOrders, completedOrders: j.state.completedOrders, activeOrderId: j.state.activeOrderId, events: (j.state.events || []).map((e) => e.type + '#' + e.seq), ordersTop: Object.keys((j.state.orders || [])[0] || {}).join(',') }));

const join = await call(page, 'POST', '/PackSort/api/scan/join', { roomCode: room, key });
console.log('JOIN:', join.status, JSON.stringify(join.data).slice(0, 200));
await waitUi(page, () => { const e = document.querySelector('#view-playing'); return e && !e.hidden; }, undefined, 9000);
await sleep(1100);
let st = await getState(page, sid);
const brief = (o) => { if (!o) return null; const x = {}; for (const k of Object.keys(o)) { const v = o[k]; if (v && typeof v === 'object') { x[k] = Array.isArray(v) ? ('[array ' + v.length + '] ' + JSON.stringify(v).slice(0, 260)) : JSON.stringify(v).slice(0, 200); } else if (typeof v === 'string' && v.length > 120) { x[k] = v.slice(0, 120) + '…'; } else { x[k] = v; } } return x; };
console.log('AFTER JOIN state:', JSON.stringify({ status: st.status, revision: st.revision, activeOrderId: st.activeOrderId, events: (st.events || []).map((e) => e.seq + ':' + e.type + ':' + (e.title || '')), orders: (st.orders || []).slice(0, 2).map(brief) }, null, 1));
let sn = await voiceSnap(page);
console.log('VOICE after join:', JSON.stringify({ log: sn.log.map((x) => ({ key: x.key, spoken: x.spoken, reason: x.reason, deduped: x.deduped, text: x.text && x.text.slice(0, 50) })), utter: sn.utter.length, mode: sn.mode, info: sn.info }));

let actSeq = 0;
const action = async (body) => { const r = await call(page, 'POST', `/PackSort/api/sessions/${sid}/action`, Object.assign({ key, actionId: 'r4probe-' + Date.now() + '-' + (++actSeq) }, body)); if (!(r.status === 200 && r.data && r.data.ok)) console.log('ACTION FAIL', JSON.stringify(r).slice(0, 400)); return r; };

for (let n = 0; n < 6; n++) {
  st = await getState(page, sid);
  const o = (st.orders || []).find((x) => x.id === st.activeOrderId);
  if (!o) { console.log('NO ACTIVE ORDER; status=', st.status); break; }
  console.log(`\n== loop ${n}: active=${o.id} sku=${o.sku} stage=${o.stage} status=${o.status} fields=${Object.keys(o).join(',')}`);
  console.log('   goodsBarcode=', o.goodsBarcode, ' goodsBarcodeUrl=', o.goodsBarcodeUrl, ' numericFields=', JSON.stringify(o.numericFields), ' rawCode=', o.rawCode, ' barcode=', o.barcode, ' requiredSpecBarcode=', o.requiredSpecBarcode);
  if (o.stage === 'awaiting_order') {
    const raw = o.goodsBarcode || ('PSSKU:' + o.sku);
    const r = await action({ type: 'scan', rawCode: raw });
    console.log('   scan', raw, '→', r.status, JSON.stringify(r.data).slice(0, 160));
    await sleep(260);
    st = await getState(page, sid);
    console.log('   after scan: activeOrderId=', st.activeOrderId, ' sameOrder stage=', ((st.orders || []).find((x) => x.id === st.activeOrderId) || {}).stage, ' events=', (st.events || []).map((e) => e.seq + ':' + e.type + ':' + (e.title || '') + ':' + (e.message || '').slice(0, 60)).slice(-8));
    await sleep(500);
    sn = await voiceSnap(page);
    console.log('   voice log:', JSON.stringify(sn.log.map((x) => ({ key: x.key, spoken: x.spoken, reason: x.reason, deduped: x.deduped, text: x.text && x.text.slice(0, 46) }))), 'utter=', JSON.stringify(sn.utter.map((u) => u.text.slice(0, 40))));
  }
  st = await getState(page, sid);
  const o2 = (st.orders || []).find((x) => x.id === st.activeOrderId);
  if (!o2 || o2.stage === 'done' || o2.status === 'Completed') { continue; }
  if (o2.stage === 'awaiting_numeric') {
    const fields = o2.numericFields || [];
    console.log('   numeric stage: fields=', JSON.stringify(fields), ' activeIncident=', JSON.stringify(st.activeIncident || null).slice(0, 260));
    const values = {}; fields.forEach((f) => { values[f.key] = String(f.value); });
    const r = await action({ type: 'numeric', values });
    console.log('   numeric submit', JSON.stringify(values), '→', r.status, JSON.stringify(r.data).slice(0, 120));
    await sleep(420);
    sn = await voiceSnap(page);
    console.log('   voice log:', JSON.stringify(sn.log.map((x) => ({ key: x.key, spoken: x.spoken, reason: x.reason, deduped: x.deduped, text: x.text && x.text.slice(0, 46) }))));
  } else if (o2.stage === 'awaiting_spec') {
    console.log('   UNEXPECTED awaiting_spec in goods');
    break;
  } else if (o2.stage === 'awaiting_labels') {
    console.log('   UNEXPECTED awaiting_labels in goods');
    break;
  }
}

st = await getState(page, sid);
console.log('\nFINAL state after probe:', JSON.stringify({ status: st.status, revision: st.revision, completed: (st.orders || []).filter((x) => x.status === 'Completed').length, events: (st.events || []).map((e) => e.seq + ':' + e.type + ':' + (e.title || '')) }));
const ab = await call(page, 'POST', `/PackSort/api/sessions/${sid}/abandon`, {});
console.log('ABANDON:', ab.status, JSON.stringify(ab.data).slice(0, 100));
await page.close();
process.exit(0);
