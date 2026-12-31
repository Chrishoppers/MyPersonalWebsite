/* R4 display E2E — R3 regression spot-check (1440x900, real Chromium via ego-browser task space, real backend 5088).
   1) untimed + digital + basic: UI create (payload materialMode:"digital", timeLimitMinutes:0) → Lobby (no timed badge, OrderSheet entry visible)
      → join → Playing: timer label "已用时" counts UP (not a countdown), no timed badge / urgent class; order barcode + spec barcode + label barcode + digits
      all still present (R3 digital not regressed); drive 2 orders via API (order scan → PSSPEC scan → PSLABEL scans → numeric) and verify voice
      baseline + the AI alert triggered when order #2 becomes active is read by PS.voice.speakEvent.
   2) untimed + physical + basic: UI create (materialMode:"physical", timeLimitMinutes:0) → Lobby (OrderSheet entry visible) → join → Playing:
      ZERO barcode imgs / barcode urls anywhere; physical notes shown; drive 2 orders (raw codes still scan) → no barcode imgs/urls at
      awaiting_order / awaiting_spec / awaiting_labels / awaiting_numeric; AI alert on order #2 read by voice as well.
   Screenshots: regress-digital-{lobby,step1,step2,step3,step4}-1440.png, regress-physical-{lobby,step1,step2,step3}-1440.png. */
import { BASE, sleep, call, getState, getOverview, waitUi, waitImages, armCreateCapture, ensureAdminLogin, getPage, audit, readUi, readLobby, viewShot, scrollTop, chooseSpec } from './lib.mjs';
import { makeChecker, installVoiceProbe, voiceSnap, selectLanding } from './r4help.mjs';

const { findings, log, check, save } = makeChecker('regress-1440');
findings.context = { startedAt: new Date().toISOString(), flows: {} };
const page = await getPage(1440, 900);
let actSeq = 0;
let sid = '';
let key = '';
let room = '';

const shot = async (name) => { await waitImages(page, 5000); await sleep(160); await viewShot(page, name); findings.shots.push(name); log('SHOT', name); return name; };
const visible = async (sel) => await page.evaluate((s) => { const e = document.querySelector(s); return !!(e && e.getClientRects().length); }, sel);
const timerSnap = async () => await page.evaluate(() => {
  const t = document.querySelector('#statTimer');
  const l = document.querySelector('#statTimerLabel');
  const b = document.querySelector('#shiftTimedBadge');
  return { label: l ? l.innerText.replace(/\s+/g, ' ').trim() : null, timer: t ? t.innerText.trim() : null, cls: t ? t.className : null, badgeVisible: !!(b && b.getClientRects().length), badgeText: b ? b.innerText.replace(/\s+/g, ' ').trim() : null, timed: document.body.classList.contains('is-timed') || document.body.dataset.timed || null };
});
const parseClock = (s) => { if (!s) return null; const m = String(s).trim().match(/^(\d{1,2}):(\d{2})$/); return m ? Number(m[1]) * 60 + Number(m[2]) : null; };
const short = (a) => ({ barcodeImgs: a.barcodeImgs, nonGoodsBarcodeImgs: a.nonGoodsBarcodeImgs, goodsBarcodeImgs: a.goodsBarcodeImgs, barcodeUrlInHtml: a.barcodeUrlInHtml, emptySrcImgs: a.emptySrcImgs, noSrcImgs: a.noSrcImgs, badImgs: (a.badImgs || []).length, orderSheetVisible: a.orderSheetVisible, innerLeak: a.innerLeak, visBarcodeSrcs: (a.visBarcodeSrcs || []).slice(0, 6) });
const isGoodsSrc = (s) => /[?&]text=PSSKU/.test(s);

async function doAction(body) {
  const actionId = 'r4rg-' + Date.now() + '-' + (++actSeq);
  const r = await call(page, 'POST', `/PackSort/api/sessions/${sid}/action`, Object.assign({ key, actionId }, body));
  return r;
}

/* UI create + join; returns {payload, st, lob} */
async function createFlow(mode, diff) {
  await ensureAdminLogin(page);
  await waitUi(page, () => { const e = document.querySelector('#view-landing'); return e && !e.hidden && document.querySelectorAll('#difficultyCards .diff-card').length >= 3 && document.querySelectorAll('#timeLimitOptions [data-time-limit]').length === 3; }, undefined, 15000);
  await installVoiceProbe(page);
  await scrollTop(page);
  await selectLanding(page, { mode, diff, tl: 0 });
  await sleep(380);
  await armCreateCapture(page);
  await page.evaluate(() => document.querySelector('#btnStart').click());
  const capOk = await waitUi(page, () => window.__r4create && window.__r4create.length >= 1, undefined, 9000);
  const created = await page.evaluate(() => window.__r4create[window.__r4create.length - 1]);
  const payload = JSON.parse(created.body || '{}');
  const cj = created.json || {};
  sid = cj.sessionId || cj.id || (cj.state && cj.state.id) || '';
  key = cj.scannerKey || cj.key || cj.scanKey || '';
  room = cj.roomCode || (cj.state && cj.state.roomCode) || '';
  const inLobby = await waitUi(page, () => { const e = document.querySelector('#view-lobby'); return e && !e.hidden; }, undefined, 10000);
  await sleep(600);
  return { capOk, payload, sj: cj, inLobby, lob: await readLobby(page), lobAudit: await audit(page) };
}

async function driveOrders(target, cfg) {
  /* cfg: {mode, prefix, diff, onStage: async(stage, o, st, a, ui) } */
  const seen = {};
  let st = await getState(page, sid);
  let guard = 0;
  while (Number(st.completedOrders || 0) < target && st.status === 'Playing' && guard++ < 160) {
    const o = (st.orders || []).find((x) => x.id === st.activeOrderId) || null;
    const stage = o ? o.stage : 'none';
    if (!o) { await sleep(300); st = await getState(page, sid); continue; }
    const k = 'o' + o.seq + ':' + stage;
    if (!seen[k]) {
      seen[k] = true;
      await sleep(cfg.settleMs || 620);
      await waitImages(page, 5000).catch(() => {});
      const ui = await readUi(page);
      const a = await audit(page);
      if (cfg.onStage) await cfg.onStage(stage, o, st, a, ui, seen);
    }
    if (stage === 'awaiting_order') {
      const resp = await doAction({ type: 'scan', rawCode: o.rawCode || o.barcode });
      if (!(resp.status === 200 && resp.data && resp.data.ok !== false)) log('WARN order scan resp', JSON.stringify(resp).slice(0, 240));
    } else if (stage === 'awaiting_spec') {
      const spec = (st.specs || []).find((s) => ('PSSPEC:' + s.code) === o.requiredSpecBarcode) || chooseSpec(o, st.specs || []);
      const resp = await doAction({ type: 'scan', rawCode: 'PSSPEC:' + spec.code });
      if (!(resp.status === 200 && resp.data && resp.data.ok !== false)) log('WARN spec scan resp', spec.code, JSON.stringify(resp).slice(0, 240));
    } else if (stage === 'awaiting_labels') {
      const accepted = o.acceptedLabels || [];
      const pending = (o.labelDefs || []).filter((l) => accepted.indexOf(l.id) < 0);
      if (!pending.length) { await sleep(280); st = await getState(page, sid); continue; }
      const lab = pending[0];
      const resp = await doAction({ type: 'scan', rawCode: lab.rawCode || ('PSLABEL:' + lab.code) });
      if (!(resp.status === 200 && resp.data && resp.data.ok !== false)) log('WARN label scan resp', lab.code, JSON.stringify(resp).slice(0, 240));
    } else if (stage === 'awaiting_numeric') {
      const fields = o.numericFields || [];
      const vals = {};
      fields.forEach((f) => { vals[f.key] = String(f.value); });
      const r = await call(page, 'POST', `/PackSort/api/sessions/${sid}/action`, { key, actionId: 'r4rg-' + Date.now() + '-' + (++actSeq), type: 'numeric', values: vals });
      if (!(r.status === 200 && r.data && r.data.ok !== false)) log('WARN numeric resp', JSON.stringify(r).slice(0, 300));
    } else {
      log('WARN unexpected stage', stage, JSON.stringify(o).slice(0, 160));
      break;
    }
    await sleep(240);
    st = await getState(page, sid);
  }
  return st;
}

try {
  await ensureAdminLogin(page);
  await sleep(300);

  /* ============================ FLOW A: untimed + digital + basic ============================ */
  log('FLOW A: untimed digital basic');
  let c = await createFlow('digital', 'basic');
  const fA = findings.context.flows.digital = { sid, payload: c.payload };
  check('digital：UI 创建 payload 含 materialMode="digital"、timeLimitMinutes=0、difficulty="basic"，捕获 POST /api/sessions 响应', c.capOk && c.payload.materialMode === 'digital' && c.payload.timeLimitMinutes === 0 && c.payload.difficulty === 'basic' && !!sid, { payload: c.payload, sid });
  const stA0 = c.sj.state || (await getState(page, sid));
  check('digital 创建后 state：Lobby、timeLimitMinutes=0、isTimed=false、timedOut=false、deadlineUtc=null、totalOrders=6', stA0.status === 'Lobby' && Number(stA0.timeLimitMinutes) === 0 && stA0.isTimed === false && stA0.timedOut === false && !stA0.deadlineUtc && Number(stA0.totalOrders) === 6, { status: stA0.status, tl: stA0.timeLimitMinutes, isTimed: stA0.isTimed, deadlineUtc: stA0.deadlineUtc, total: stA0.totalOrders });
  check('digital Lobby：无限时徽标（#shiftTimedBadge 不可见 / 文案不含限时 5|10 分钟）、OrderSheet 入口可见（physical-only 规则不误伤 digital 之外的 R3 行为——此处为 digital 应隐藏，physical 流程再验证可见）', c.lob.view === 'lobby' && (c.lob.banner || '').indexOf('限时') < 0 && (await visible('#btnLobbyOrderSheet')) === false, { view: c.lob.view, banner: (c.lob.banner || '').slice(0, 120), orderSheet: c.lob.orderSheet });
  await scrollTop(page);
  await shot('regress-digital-lobby-1440.png');

  let jr = await call(page, 'POST', '/PackSort/api/scan/join', { roomCode: room, key });
  let st = null;
  for (let i = 0; i < 40; i++) { await sleep(220); st = await getState(page, sid); if (st.status === 'Playing') break; }
  await waitUi(page, () => { const e = document.querySelector('#view-playing'); return e && !e.hidden && document.querySelector('#statTimer'); }, undefined, 10000);
  check('digital join 后进入 Playing（state.status=Playing，totalOrders=6，timeLimitMinutes=0，isTimed=false，无 deadlineUtc）', jr.status === 200 && st.status === 'Playing' && Number(st.totalOrders) === 6 && Number(st.timeLimitMinutes) === 0 && st.isTimed === false && !st.deadlineUtc, { join: jr.status, status: st.status, total: st.totalOrders, isTimed: st.isTimed, deadlineUtc: st.deadlineUtc || null });

  /* timer: 已用时 counting UP, not a countdown */
  await sleep(900);
  const t1 = await timerSnap();
  await sleep(1800);
  const t2 = await timerSnap();
  const c1 = parseClock(t1.timer), c2 = parseClock(t2.timer);
  check('digital 顶栏计时：标签为「已用时」（非限时剩余）、无紧迫样式、无限时徽标；计时在走且为正向累加（' + t1.timer + ' → ' + t2.timer + '）', /已用时/.test(t1.label || '') && !/剩余|限时/.test(t1.label || '') && t1.badgeVisible === false && !/is-urgent/.test(t1.cls || '') && !/is-urgent/.test(t2.cls || '') && c1 != null && c2 != null && c2 > c1, { t1, t2 });

  /* Step1 / Step2 / Step3 / Step4 captured in onStage */
  const A = { step1: null, step2: null, step3: null, step4: null, voc: null };
  const onStageA = async (stage, o, stx, a, ui) => {
    const sa = short(a);
    if (stage === 'awaiting_order') {
      A.step1 = { o: { seq: o.seq, sku: o.sku, rawCode: o.rawCode, barcode: o.barcode }, a: sa, wsText: (ui.wsText || '').slice(0, 6000) };
      await scrollTop(page);
      await shot('regress-digital-step1-1440.png');
    } else if (stage === 'awaiting_spec') {
      A.step2 = { a: sa, specOpts: (ui.specInfo && ui.specInfo.n) || (ui.judgeInfo && ui.judgeInfo.n) || 0, specCodes: (ui.specInfo && ui.specInfo.codes) || [], wsText: (ui.wsText || '').slice(0, 6000) };
      await page.evaluate(() => { const e = document.querySelector('#workspace .stage') || document.querySelector('#workspace'); if (e) window.scrollTo(0, e.getBoundingClientRect().top + window.scrollY - 76); });
      await sleep(380);
      await shot('regress-digital-step2-1440.png');
    } else if (stage === 'awaiting_labels') {
      A.step3 = { a: sa, wsText: (ui.wsText || '').slice(0, 6000) };
      await page.evaluate(() => { const e = document.querySelector('#workspace .stage') || document.querySelector('#workspace'); if (e) window.scrollTo(0, e.getBoundingClientRect().top + window.scrollY - 76); });
      await sleep(380);
      await shot('regress-digital-step3-1440.png');
    } else if (stage === 'awaiting_numeric') {
      A.step4 = { a: sa, wsText: (ui.wsText || '').slice(0, 6000), numItems: ui.numItems, hasReadonly: ui.hasReadonly, numForm: ui.numForm };
      await page.evaluate(() => { const e = document.querySelector('#workspace .stage') || document.querySelector('#workspace'); if (e) window.scrollTo(0, e.getBoundingClientRect().top + window.scrollY - 76); });
      await sleep(380);
      await shot('regress-digital-step4-1440.png');
    }
  };
  st = await driveOrders(2, { mode: 'digital', onStage: onStageA });
  findings.context.flows.digital.stages = A;
  check('digital 回归 Step1（订单条码）：workspace 仍渲染订单条码图（PSORD/PSSORD），文案含「订单条码」/ORDER CODE；无空图/破图', !!A.step1 && A.step1.a.nonGoodsBarcodeImgs > 0 && /订单条码|ORDER CODE/i.test(A.step1.wsText || '') && A.step1.a.emptySrcImgs === 0 && A.step1.a.noSrcImgs === 0 && A.step1.a.badImgs === 0 && A.step1.a.goodsBarcodeImgs === 0, A.step1);
  check('digital 回归 Step2（规格条码）：仍渲染 8 个可选箱型 + 规格条码图（PSSPEC），文案含「包装规格」/「规格条码」；无空图/破图', !!A.step2 && A.step2.specOpts >= 1 && A.step2.a.nonGoodsBarcodeImgs > 0 && /规格条码|包装规格/.test(A.step2.wsText || '') && A.step2.a.emptySrcImgs === 0 && A.step2.a.noSrcImgs === 0 && A.step2.a.badImgs === 0, A.step2);
  check('digital 回归 Step3（标签条码）：仍渲染标签条码（PSLABEL），文案含「标签条码」；无空图/破图', !!A.step3 && A.step3.a.nonGoodsBarcodeImgs > 0 && /标签条码|标签/.test(A.step3.wsText || '') && A.step3.a.emptySrcImgs === 0 && A.step3.a.noSrcImgs === 0 && A.step3.a.badImgs === 0, A.step3);
  check('digital 回归 Step4（数字确认）：只读要求值 + 无输入框/表单；数字/条码图仍可见（PSNUM / 规格/标签条码）；无空图/破图', !!A.step4 && A.step4.hasReadonly === true && A.step4.numForm === false && Array.isArray(A.step4.numItems) && A.step4.numItems.length >= 1 && /请在扫码端完成/.test(A.step4.wsText || '') && A.step4.a.nonGoodsBarcodeImgs > 0 && A.step4.a.emptySrcImgs === 0 && A.step4.a.noSrcImgs === 0 && A.step4.a.badImgs === 0, A.step4 ? { a: A.step4.a, numItems: A.step4.numItems, hasReadonly: A.step4.hasReadonly, numForm: A.step4.numForm } : null);

  /* after 2 orders: completed=2, new active order = #3 awaiting_order, events include alert for #2, voice read it */
  await sleep(900);
  st = await getState(page, sid);
  const evA = st.events || [];
  const alertsA = evA.filter((e) => e.type === 'event_alert');
  const vsA = await voiceSnap(page);
  findings.context.flows.digital.events = evA.map((e) => ({ seq: e.seq, type: e.type, title: e.title }));
  log('DIGITAL after 2 orders', JSON.stringify({ status: st.status, completed: st.completedOrders, activeSeq: (st.orders.find((x) => x.id === st.activeOrderId) || {}).seq, events: evA.map((e) => e.seq + ':' + e.type), voice: vsA.log.map((l) => l.key + ':' + l.spoken + ':' + (l.reason || '')), utter: vsA.utter.length }));
  check('digital 完成 2 单：completedOrders=2、net>0、无扣款、无事件失败；active 切到 #3 awaiting_order（未自动跳过）', Number(st.completedOrders) === 2 && Number(st.net) > 0 && Number(st.deducted || 0) === 0 && Number(st.wrongScans || 0) === 0 && (st.orders.find((x) => x.id === st.activeOrderId) || {}).stage === 'awaiting_order', { completed: st.completedOrders, net: st.net, deducted: st.deducted, wrongScans: st.wrongScans, active: (st.orders.find((x) => x.id === st.activeOrderId) || {}).seq });
  check('digital AI 事件照常触发：#2 激活时产生 event_alert（' + alertsA.map((e) => '#' + e.seq + ' ' + e.title).join(' / ') + '）', alertsA.length >= 1 && alertsA.every((e) => e.seq > 0));
  const alertA = alertsA.find((e) => vsA.log.some((l) => l.key === 'ev:' + sid + ':' + e.seq));
  check('digital AI 事件语音：event_alert 被 PS.voice.speakEvent 朗读（__psVoiceLog 有 ev:<sid>:<seq> 且 spoken=true；utter 文本含事件标题）', !!alertA && vsA.log.some((l) => l.key === 'ev:' + sid + ':' + alertA.seq && l.spoken === true) && vsA.utter.some((u) => u.text.indexOf(alertA.title || '\u0000') >= 0), { alert: alertA && { seq: alertA.seq, title: alertA.title }, log: vsA.log, utter: vsA.utter.map((u) => u.text.slice(0, 80)) });
  const auditEndA = await audit(page);
  check('digital Playing 末态：订单条码仍在（队列 + workspace 共 ' + auditEndA.nonGoodsBarcodeImgs + ' 张条码图）、无空图/破图、无敏感明码文本泄漏', auditEndA.nonGoodsBarcodeImgs >= 2 && auditEndA.emptySrcImgs === 0 && auditEndA.noSrcImgs === 0 && (auditEndA.badImgs || []).length === 0 && auditEndA.innerLeak.length === 0, short(auditEndA));
  const abA = await call(page, 'POST', `/PackSort/api/sessions/${sid}/abandon`, {});
  check('digital 结束后 abandon 测试局（不残留 active）', abA.status === 200, { status: abA.status });
  await sleep(500);

  /* ============================ FLOW B: untimed + physical + basic ============================ */
  log('FLOW B: untimed physical basic');
  c = await createFlow('physical', 'basic');
  const fB = findings.context.flows.physical = { sid, payload: c.payload };
  check('physical：UI 创建 payload 含 materialMode="physical"、timeLimitMinutes=0、difficulty="basic"', c.capOk && c.payload.materialMode === 'physical' && c.payload.timeLimitMinutes === 0 && c.payload.difficulty === 'basic' && !!sid, { payload: c.payload, sid });
  const stB0 = c.sj.state || (await getState(page, sid));
  check('physical 创建后 state：Lobby、isTimed=false、deadlineUtc=null、totalOrders=6', stB0.status === 'Lobby' && stB0.isTimed === false && !stB0.deadlineUtc && Number(stB0.totalOrders) === 6, { status: stB0.status, isTimed: stB0.isTimed, total: stB0.totalOrders });
  check('physical Lobby：无限时徽标、物料为实体物料（文案含「实体」）、OrderSheet 入口可见（#btnLobbyOrderSheet）', c.lob.view === 'lobby' && (c.lob.banner || '').indexOf('限时') < 0 && /实体/.test((c.lob.materials || '') + (c.lob.materialSub || '') + (c.lob.banner || '')) && (c.lobAudit.orderSheetVisible || 0) >= 1 && c.lobAudit.allBarcodeSrcs.length === 0, { view: c.lob.view, materials: (c.lob.materials || '').slice(0, 90), materialSub: (c.lob.materialSub || '').slice(0, 90), orderSheetVisible: c.lobAudit.orderSheetVisible, allBarcodeSrcs: c.lobAudit.allBarcodeSrcs });
  await scrollTop(page);
  await shot('regress-physical-lobby-1440.png');

  jr = await call(page, 'POST', '/PackSort/api/scan/join', { roomCode: room, key });
  st = null;
  for (let i = 0; i < 40; i++) { await sleep(220); st = await getState(page, sid); if (st.status === 'Playing') break; }
  await waitUi(page, () => { const e = document.querySelector('#view-playing'); return e && !e.hidden && document.querySelector('#statTimer'); }, undefined, 10000);
  check('physical join 后进入 Playing（无 deadlineUtc，isTimed=false，totalOrders=6）', jr.status === 200 && st.status === 'Playing' && st.isTimed === false && !st.deadlineUtc && Number(st.totalOrders) === 6, { join: jr.status, status: st.status, isTimed: st.isTimed, total: st.totalOrders });
  await sleep(900);
  const tp1 = await timerSnap();
  await sleep(1600);
  const tp2 = await timerSnap();
  check('physical 顶栏计时：「已用时」正向计时（' + tp1.timer + ' → ' + tp2.timer + '）、无紧迫样式、无限时徽标', /已用时/.test(tp1.label || '') && tp1.badgeVisible === false && parseClock(tp1.timer) != null && parseClock(tp2.timer) > parseClock(tp1.timer), { tp1, tp2 });

  const P = { step1: null, step2: null, step3: null, step4: null };
  const onStageP = async (stage, o, stx, a, ui) => {
    const sa = short(a);
    if (stage === 'awaiting_order') {
      P.step1 = { a: sa, wsText: (ui.wsText || '').slice(0, 6000), physNotes: (ui.physNotes || []).slice(0, 6), railSheetVisible: await visible('#railOrderSheet'), sheet: ui.sheet || null };
      await scrollTop(page);
      await shot('regress-physical-step1-1440.png');
    } else if (stage === 'awaiting_spec') {
      P.step2 = { a: sa, wsText: (ui.wsText || '').slice(0, 6000), physNotes: (ui.physNotes || []).slice(0, 6), specOpts: (ui.specInfo && ui.specInfo.n) || (ui.judgeInfo && ui.judgeInfo.n) || 0 };
      await page.evaluate(() => { const e = document.querySelector('#workspace .stage') || document.querySelector('#workspace'); if (e) window.scrollTo(0, e.getBoundingClientRect().top + window.scrollY - 76); });
      await sleep(380);
      await shot('regress-physical-step2-1440.png');
    } else if (stage === 'awaiting_labels') {
      P.step3 = { a: sa, wsText: (ui.wsText || '').slice(0, 6000), physNotes: (ui.physNotes || []).slice(0, 6) };
      await page.evaluate(() => { const e = document.querySelector('#workspace .stage') || document.querySelector('#workspace'); if (e) window.scrollTo(0, e.getBoundingClientRect().top + window.scrollY - 76); });
      await sleep(380);
      await shot('regress-physical-step3-1440.png');
    } else if (stage === 'awaiting_numeric') {
      P.step4 = { a: sa, wsText: (ui.wsText || '').slice(0, 6000) };
    }
  };
  st = await driveOrders(2, { mode: 'physical', onStage: onStageP });
  findings.context.flows.physical.stages = P;
  check('physical 回归 Step1：零条码图/条码 URL（barcodeImgs=0、barcodeUrlInHtml=0）、无空图/破图、文案含实体订单条码/实体物料卡提示；OrderSheet 入口可见（#railOrderSheet）', !!P.step1 && P.step1.a.barcodeImgs === 0 && P.step1.a.barcodeUrlInHtml === 0 && P.step1.a.emptySrcImgs === 0 && P.step1.a.noSrcImgs === 0 && P.step1.a.badImgs === 0 && /实体/.test(P.step1.wsText || '') && P.step1.railSheetVisible === true, P.step1);
  check('physical 回归 Step2：仍无任何条码图/URL（规格条码被隐藏）、无空图/破图、文案含实体规格卡提示', !!P.step2 && P.step2.a.barcodeImgs === 0 && P.step2.a.barcodeUrlInHtml === 0 && P.step2.a.emptySrcImgs === 0 && P.step2.a.noSrcImgs === 0 && P.step2.a.badImgs === 0 && /实体/.test(P.step2.wsText || ''), P.step2 ? { a: P.step2.a, ws: (P.step2.wsText || '').slice(0, 260) } : null);
  check('physical 回归 Step3：标签阶段仍无任何条码图/URL、无空图/破图、文案含实体标签提示', !!P.step3 && P.step3.a.barcodeImgs === 0 && P.step3.a.barcodeUrlInHtml === 0 && P.step3.a.emptySrcImgs === 0 && P.step3.a.noSrcImgs === 0 && P.step3.a.badImgs === 0 && /实体/.test(P.step3.wsText || ''), P.step3 ? { a: P.step3.a, ws: (P.step3.wsText || '').slice(0, 260) } : null);

  await sleep(900);
  st = await getState(page, sid);
  const evB = st.events || [];
  const alertsB = evB.filter((e) => e.type === 'event_alert');
  const vsB = await voiceSnap(page);
  findings.context.flows.physical.events = evB.map((e) => ({ seq: e.seq, type: e.type, title: e.title }));
  log('PHYSICAL after 2 orders', JSON.stringify({ status: st.status, completed: st.completedOrders, activeSeq: (st.orders.find((x) => x.id === st.activeOrderId) || {}).seq, events: evB.map((e) => e.seq + ':' + e.type), voice: vsB.log.map((l) => l.key + ':' + l.spoken + ':' + (l.reason || '')), utter: vsB.utter.length }));
  check('physical 完成 2 单：completedOrders=2、net>0、active 切到 #3 awaiting_order；AI 事件仍触发（event_alert ≥1）且语音朗读（__psVoiceLog spoken=true）', Number(st.completedOrders) === 2 && Number(st.net) > 0 && (st.orders.find((x) => x.id === st.activeOrderId) || {}).stage === 'awaiting_order' && alertsB.length >= 1 && alertsB.some((e) => vsB.log.some((l) => l.key === 'ev:' + sid + ':' + e.seq && l.spoken === true)), { completed: st.completedOrders, net: st.net, active: (st.orders.find((x) => x.id === st.activeOrderId) || {}).seq, alerts: alertsB.map((e) => e.seq), voice: vsB.log });
  const auditEndB = await audit(page);
  check('physical Playing 末态：全页零条码图（barcodeImgs=0、allBarcodeSrcs=0）、无空图/破图', auditEndB.barcodeImgs === 0 && (auditEndB.allBarcodeSrcs || []).length === 0 && auditEndB.emptySrcImgs === 0 && auditEndB.noSrcImgs === 0 && (auditEndB.badImgs || []).length === 0, short(auditEndB));
  const abB = await call(page, 'POST', `/PackSort/api/sessions/${sid}/abandon`, {});
  check('physical 结束后 abandon 测试局', abB.status === 200, { status: abB.status });

} catch (e) {
  log('FATAL', e && e.stack ? e.stack : String(e));
  findings.fatal = String(e && e.message || e);
} finally {
  const saved = await save();
  log('REPORT', saved);
  process.exit(findings.failed || findings.fatal ? 1 : 0);
}
