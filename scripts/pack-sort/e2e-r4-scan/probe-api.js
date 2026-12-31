'use strict';
/* R4 扫码端 API 探针：验证 goods 新状态机 / PSSKU 接单 / numeric / 事件结构与倒计时字段。只读打印，不改代码。 */
const BASE = 'http://127.0.0.1:5088';
const cookies = [];
function store(res) {
  let list = [];
  try { list = res.headers.getSetCookie ? res.headers.getSetCookie() : []; } catch (e) { list = []; }
  for (const c of list) { const pair = c.split(';')[0]; const i = pair.indexOf('='); if (i < 0) continue; const n = pair.slice(0, i).trim(), v = pair.slice(i + 1); const idx = cookies.findIndex((x) => x.n === n); if (idx >= 0) cookies[idx].v = v; else cookies.push({ n, v }); }
}
const cookieHeader = () => cookies.map((c) => c.n + '=' + c.v).join('; ');
async function login() {
  let r = await fetch(BASE + '/Auth/Login'); store(r); const html = await r.text();
  const m = html.match(/name="__RequestVerificationToken"[^>]*value="([^"]+)"/) || html.match(/value="([^"]+)"[^>]*name="__RequestVerificationToken"/);
  if (!m) throw new Error('no antiforgery');
  const body = new URLSearchParams({ username: 'admin', password: 'admin123456', returnUrl: '/PackSort', __RequestVerificationToken: m[1] });
  r = await fetch(BASE + '/Auth/Login', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'Cookie': cookieHeader() }, body: body.toString(), redirect: 'manual' });
  store(r);
  if (r.status >= 400) throw new Error('login HTTP ' + r.status);
}
async function create(difficulty, materialMode, timeLimitMinutes) {
  const q = new URLSearchParams({ difficulty, materialMode });
  if (timeLimitMinutes) q.set('timeLimitMinutes', String(timeLimitMinutes));
  const r = await fetch(BASE + '/PackSort/api/sessions?' + q.toString(), { method: 'POST', headers: { 'Content-Type': 'application/json', 'Cookie': cookieHeader() }, body: '{}' });
  const j = await r.json();
  if (!r.ok || !j.sessionId) throw new Error('create failed ' + r.status + ' ' + JSON.stringify(j).slice(0, 300));
  return j;
}
async function post(path, body) { const r = await fetch(BASE + path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }); return { status: r.status, json: await r.json().catch(() => null) }; }
async function getState(info) { const r = await fetch(`${BASE}/PackSort/api/sessions/${info.sessionId}/state?k=${encodeURIComponent(info.scannerKey)}`); return { status: r.status, json: await r.json().catch(() => null) }; }
function brief(st) {
  if (!st) return null;
  const o = (st.orders || []).find((x) => x.id === st.activeOrderId) || null;
  return {
    status: st.status, rev: st.revision, active: st.activeOrderId, completed: st.completedOrders, total: st.totalOrders, net: st.net, earned: st.earned,
    isTimed: st.isTimed, timedOut: st.timedOut, limit: st.timeLimitMinutes, remaining: st.remainingSeconds, deadline: st.deadlineUtc, serverNow: st.serverNowUtc,
    goodsBarcodeTop: st.goodsBarcode, activeStage: o && o.stage, activeSku: o && o.sku, activeGoodsBarcode: o && o.goodsBarcode, activeName: o && o.name, activeOrderNo: o && o.orderNo,
    activeBarcode: o && o.barcode, activeBarcodeUrl: o && o.barcodeUrl, activeSpecBarcode: o && o.requiredSpecBarcode, activeNumeric: o && (o.numericFields || []).map((f) => ({ key: f.key, label: f.label, value: f.value, maxLength: f.maxLength })),
    activeLabels: o && o.labels, activeLabelDefs: o && (o.labelDefs || []).map((d) => ({ id: d.id, name: d.name, rawCode: d.rawCode, barcodeUrl: d.barcodeUrl })),
    allDigits: st.allDigits && st.allDigits.length, allLabelsRaw: (st.allLabels || []).map((d) => ({ id: d.id, rawCode: d.rawCode, barcodeUrl: d.barcodeUrl })).slice(0, 2),
    events: (st.events || []).map((e) => ({ seq: e.seq, type: e.type, outcome: e.outcome, title: e.title, message: e.message })),
    orderLabelsCount: (st.orders || []).map((x) => ({ seq: x.seq, sku: x.sku, stage: x.stage, labels: (x.labels || []).length, extra: (x.extraLabels || []).length, num: (x.numericFields || []).length, status: x.status })),
  };
}
(async () => {
  await login();
  const info = await create('basic', 'goods');
  const joined = await post('/PackSort/api/scan/join', { roomCode: info.roomCode, key: info.scannerKey });
  console.log('JOIN', joined.status, joined.json && joined.json.ok, JSON.stringify(brief(joined.json && joined.json.state)));
  let st = (await getState(info)).json;
  const o1 = st.orders.find((x) => x.id === st.activeOrderId);
  const sku1 = o1.goodsBarcode || o1.sku;
  console.log('SCAN1 raw=', sku1);
  let res = await post(`/PackSort/api/sessions/${info.sessionId}/action`, { key: info.scannerKey, actionId: 'probe-1', type: 'scan', rawCode: sku1 });
  console.log('SCAN1 RES', res.status, JSON.stringify({ ok: res.json && res.json.ok, outcome: res.json && res.json.outcome, message: res.json && res.json.message, duplicate: res.json && res.json.duplicate, events: res.json && (res.json.events || []).map((e) => e.type + ':' + (e.outcome || '')), state: brief(res.json && res.json.state) }));
  st = (await getState(info)).json;
  let o = st.orders.find((x) => x.id === st.activeOrderId);
  if (o && o.stage === 'awaiting_numeric') {
    const values = o.numericFields.map((f) => String(f.value));
    res = await post(`/PackSort/api/sessions/${info.sessionId}/action`, { key: info.scannerKey, actionId: 'probe-2', type: 'numeric', values });
    console.log('NUMERIC RES', res.status, JSON.stringify({ ok: res.json && res.json.ok, outcome: res.json && res.json.outcome, message: res.json && res.json.message, events: res.json && (res.json.events || []).map((e) => e.type + ':' + (e.outcome || '')), state: brief(res.json && res.json.state) }));
  } else {
    console.log('after scan1 not numeric: stage=', o && o.stage);
  }
  st = (await getState(info)).json;
  o = st.orders.find((x) => x.id === st.activeOrderId);
  console.log('NEXT ACTIVE', JSON.stringify({ seq: o && o.seq, sku: o && o.sku, goods: o && o.goodsBarcode, stage: o && o.stage, name: o && o.name, num: o && (o.numericFields || []).length, labels: o && o.labels, extra: o && o.extraLabels }));
  if (o) {
    const sku2 = o.goodsBarcode || o.sku;
    res = await post(`/PackSort/api/sessions/${info.sessionId}/action`, { key: info.scannerKey, actionId: 'probe-3', type: 'scan', rawCode: sku2 });
    console.log('SCAN2 RES', res.status, JSON.stringify({ ok: res.json && res.json.ok, outcome: res.json && res.json.outcome, message: res.json && res.json.message, events: res.json && (res.json.events || []).map((e) => e.type + ':' + (e.outcome || '') + ':' + (e.title || '') + '|' + (e.message || '')), state: brief(res.json && res.json.state) }));
    st = (await getState(info)).json;
    o = st.orders.find((x) => x.id === st.activeOrderId);
    if (o && o.stage === 'awaiting_numeric') {
      const values = o.numericFields.map((f) => String(f.value));
      res = await post(`/PackSort/api/sessions/${info.sessionId}/action`, { key: info.scannerKey, actionId: 'probe-4', type: 'numeric', values });
      console.log('NUMERIC2 RES', res.status, JSON.stringify({ ok: res.json && res.json.ok, outcome: res.json && res.json.outcome, message: res.json && res.json.message, events: res.json && (res.json.events || []).map((e) => e.type + ':' + (e.outcome || '') + ':' + (e.title || '') + '|' + (e.message || '')), state: brief(res.json && res.json.state) }));
    }
  }
  // timed probe
  const infoT = await create('basic', 'goods', 5);
  const joinedT = await post('/PackSort/api/scan/join', { roomCode: infoT.roomCode, key: infoT.scannerKey });
  console.log('JOIN TIMED', joinedT.status, JSON.stringify(brief(joinedT.json && joinedT.json.state)));
  const infoD = await create('basic', 'digital');
  const joinedD = await post('/PackSort/api/scan/join', { roomCode: infoD.roomCode, key: infoD.scannerKey });
  console.log('JOIN DIGITAL', joinedD.status, JSON.stringify(brief(joinedD.json && joinedD.json.state)));
})().catch((e) => { console.error('PROBE ERR', e && e.stack || e); process.exit(1); });
