/* R4 display E2E — goods + 5min + basic full flow (1440x900, real Chromium via ego-browser task space).
   Covers: landing selection/payload, lobby, goods-only barcodes, PSSKU single-action state machine,
   readonly numeric stage, AI voice (PS.voice.speakEvent + probe), reload baseline, mute, 24/24 finish,
   finish leaderboard, Play Again same config, landing leaderboard/history after round. */
import { BASE, SHOTS, sleep, call, getState, getOverview, waitUi, waitImages, armCreateCapture, ensureAdminLogin, getPage, audit, readUi, readLobby, readFinish, viewShot, scrollTop } from './lib.mjs';
import { makeChecker, installVoiceProbe, voiceSnap, selectLanding, readLandingState, readLb, waitLbSettled, fmtMoney, compareLeaderboard } from './r4help.mjs';

const { findings, log, check, save } = makeChecker('goods-1440');
const page = await getPage(1440, 900);
const AI_TYPES = ['event_alert', 'event_bonus', 'event_fail'];
const scrollToEl = async (sel, offset = 84) => {
  await page.evaluate(({ sel, offset }) => { const e = document.querySelector(sel); if (e) window.scrollTo(0, e.getBoundingClientRect().top + window.scrollY - offset); }, { sel, offset });
  await sleep(420);
};
const shot = async (name) => { await waitImages(page, 5000); await sleep(140); await viewShot(page, name); findings.shots.push(name); log('SHOT', name); return name; };
const parseClock = (s) => {
  if (!s) return null;
  const m = String(s).trim().match(/^(\d{1,2}):(\d{2})$/);
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
};
const overflowOf = async () => await page.evaluate(() => ({ vw: window.innerWidth, docW: document.documentElement.scrollWidth, bodyW: document.body.scrollWidth, scrollX: window.scrollX }));
/* 订单队列几何审计（P0 压扁修复）：每张卡完整高度、相邻不重叠、列表可纵/横向滚动、卡片不被压缩。 */
const queueGeo = async () => await page.evaluate(() => {
  const list = document.querySelector('#ordersList');
  if (!list) return { missing: true };
  const cards = [...list.querySelectorAll(':scope > .order-card')];
  const rects = cards.map((c) => c.getBoundingClientRect());
  const hs = rects.map((r) => Math.round(r.height));
  let overlaps = 0;
  const row = getComputedStyle(list).flexDirection === 'row';
  for (let i = 1; i < rects.length; i++) {
    const a = rects[i - 1], b = rects[i];
    const hit = row ? (b.left < a.right - 1 && b.right > a.left + 1 && b.top < a.bottom - 1 && b.bottom > a.top + 1) : (b.top < a.bottom - 1);
    if (hit) overlaps++;
  }
  const cs = getComputedStyle(list);
  const first = cards[0] ? getComputedStyle(cards[0]) : null;
  return {
    n: cards.length, row,
    minH: hs.length ? Math.min(...hs) : 0, maxH: hs.length ? Math.max(...hs) : 0, heights: hs.slice(0, 5),
    overlaps,
    scrollH: list.scrollHeight, clientH: list.clientHeight, scrollW: list.scrollWidth, clientW: list.clientWidth,
    overflowY: cs.overflowY, overflowX: cs.overflowX,
    canScrollY: list.scrollHeight > list.clientHeight + 20 && /auto|scroll/.test(cs.overflowY),
    canScrollX: list.scrollWidth > list.clientWidth + 20 && /auto|scroll/.test(cs.overflowX),
    flexShrink: first ? first.flexShrink : null, flexBasis: first ? first.flexBasis : null,
    listBottom: Math.round(list.getBoundingClientRect().bottom), panelBottom: Math.round(document.querySelector('#ordersPanel').getBoundingClientRect().bottom),
    wsTop: Math.round((document.querySelector('#wsBody') || document.querySelector('.ws-panel') || document.body).getBoundingClientRect().top)
  };
});

let sid = '', key = '', room = '';
const voice = { baseSeq: 0, seen: {}, records: [] };
let st = null;

async function collectVoice(state, ctx, mutedFlag) {
  const evs = (state.events || []).filter((e) => AI_TYPES.includes(e.type)).sort((a, b) => (a.seq || 0) - (b.seq || 0));
  for (const ev of evs) {
    if (ev.seq <= voice.baseSeq || voice.seen[ev.seq]) continue;
    const k = 'ev:' + sid + ':' + ev.seq;
    const t0 = Date.now();
    let snap = null, entry = null;
    while (Date.now() - t0 < 4500) {
      snap = await voiceSnap(page);
      entry = (snap.log || []).find((x) => x.key === k);
      if (entry) break;
      await sleep(120);
    }
    voice.seen[ev.seq] = true;
    const utters = ((snap && snap.utter) || []).map((u) => (typeof u === 'string' ? u : (u && u.text) || ''));
    const rec = {
      seq: ev.seq, type: ev.type, title: ev.title || '', message: ev.message || '', ctx, ms: Date.now() - t0,
      muted: !!mutedFlag,
      entry: entry ? { key: entry.key, text: entry.text, spoken: entry.spoken, deduped: entry.deduped, reason: entry.reason || null } : null,
      utterCount: utters.length, utterLast: utters.length ? utters[utters.length - 1] : null, mode: snap && snap.mode, soundOn: snap && snap.soundOn
    };
    voice.records.push(rec);
    log('VOICE', JSON.stringify({ seq: rec.seq, type: rec.type, title: rec.title, ctx, ms: rec.ms, entry: rec.entry && { spoken: rec.entry.spoken, deduped: rec.entry.deduped, reason: rec.entry.reason }, utterCount: rec.utterCount }));
    check('语音事件 #' + ev.seq + ' ' + ev.type + '「' + rec.title + '」：显示端对该新事件调用 PS.voice.speakEvent 并写入 __psVoiceLog', !!rec.entry, { key: k, log: (snap && snap.log || []).slice(-3) });
    if (!rec.entry) continue;
    if (mutedFlag) {
      check('语音（静音）#' + ev.seq + ' ' + ev.type + '：静音时调用被拦截（spoken=false, reason=muted），不产生朗读', rec.entry.spoken === false && rec.entry.reason === 'muted' && rec.entry.deduped === false, rec.entry);
    } else {
      check('语音（开启）#' + ev.seq + ' ' + ev.type + '「' + rec.title + '」：真实朗读（spoken=true），朗读文本=事件标题+文案', rec.entry.spoken === true && rec.entry.deduped === false && !rec.entry.reason && rec.entry.text.includes(rec.title) && (utters.length > 0 && utters.indexOf(rec.entry.text) >= 0), { entry: rec.entry, utterCount: utters.length, utterLast: rec.utterLast });
    }
  }
}

async function doAction(body) {
  const actionId = 'r4e2e-' + Date.now() + '-' + Math.floor(Math.random() * 1e6);
  return await call(page, 'POST', `/PackSort/api/sessions/${sid}/action`, Object.assign({ key, actionId }, body));
}

async function overflowChecks(label) {
  const o = await overflowOf();
  check(label + '：1440 无横向溢出（docW <= innerWidth + 1）', o.docW <= o.vw + 1, o);
  return o;
}

async function numericStep(cur, label) {
  await waitUi(page, (oid) => { const w = document.querySelector('#view-playing .ws-panel'); return w && w.getAttribute('data-order-id') === oid && w.getAttribute('data-stage') === 'awaiting_numeric'; }, cur.id, 6000);
  await sleep(200);
  const uiN = await readUi(page);
  const aN = await audit(page);
  const want = (cur.numericFields || []).map((f) => f.key + '=' + String(f.value)).sort();
  const got = (uiN.numItems || []).slice().sort();
  check('Step4 #' + cur.seq + '：显示端为只读要求值态（stage-numeric-ro / readonly，无输入框、无提交按钮）', uiN.hasReadonly === true && uiN.numForm === false && uiN.numSubmit === false && uiN.inputs.length === 0 && uiN.mode === 'readonly' && /stage-numeric/.test(uiN.wsStageClass || ''), { hasReadonly: uiN.hasReadonly, numForm: uiN.numForm, numSubmit: uiN.numSubmit, inputs: uiN.inputs, mode: uiN.mode, cls: uiN.wsStageClass });
  check('Step4 #' + cur.seq + '：只读要求值与订单一致（' + want.join(', ') + '），并显示「请在扫码端完成」等待态', JSON.stringify(got) === JSON.stringify(want) && /请在扫码端完成/.test(uiN.wsText || '') && /要求值/.test(uiN.wsText || '') && /等待扫码端/.test(uiN.wsText || ''), { want, got, numHero: (uiN.numHero || '').slice(0, 90), numCount: uiN.numCount });
  check('Step4 #' + cur.seq + '：仅商品条码（全 DOM 条码图均为 PSSKU 商品码；主区只读要求值无条码图/无二维码），无其他码/无破图/无空图/无可见 OrderSheet 入口/无敏感码文本', aN.nonGoodsBarcodeSrcs.length === 0 && aN.badImgs.length === 0 && aN.emptySrcImgs === 0 && aN.noSrcImgs === 0 && aN.orderSheetVisible === 0 && aN.innerLeak.length === 0 && (aN.allBarcodeSrcs || []).every((s) => /text=PSSKU/.test(s)) && uiN.wsBarcodes.imgs === 0 && uiN.hasReadonly === true, { nonGoods: aN.nonGoodsBarcodeSrcs, badImgs: aN.badImgs, empty: aN.emptySrcImgs, noSrc: aN.noSrcImgs, visibleLinks: aN.orderSheetVisible, leak: aN.innerLeak.slice(0, 4), wsBc: uiN.wsBarcodes, barcodeImgs: aN.barcodeImgs });
  if (!numericShot) {
    numericShot = true;
    findings.context.numericExample = { seq: cur.seq, fields: want, wsText: (uiN.wsText || '').slice(0, 420) };
    await shot('goods-step4-numeric-1440.png');
    await scrollToEl('#ordersList', 150);
    await shot('goods-step4-numeric-queue-1440.png');
    await scrollTop(page);
  }
  const values = {};
  (cur.numericFields || []).forEach((f) => { values[f.key] = String(f.value); });
  const r = await doAction({ type: 'numeric', values });
  check('Step4 #' + cur.seq + '：扫码端提交正确数字 → 200 ok，本单完成并计入计件', r.status === 200 && r.data && r.data.ok === true, { status: r.status, ok: r.data && r.data.ok, events: r.data && (r.data.events || []).map((e) => e.type + (e.seq ? '#' + e.seq : '')) });
  await sleep(170);
  st = await getState(page, sid);
  await collectVoice(st, 'numeric#' + cur.seq, muteAt16 && !unmuteAt17);
}

let numericShot = false, muteAt16 = false, unmuteAt17 = false, mutedUtterCount = null;
let midShot = false, reloaded = false, reloadBaseline = null, mutedAlertSeen = false;

async function beforeComplete(o) {
  if (o.seq === 16 && !muteAt16) {
    muteAt16 = true;
    await page.evaluate(() => document.querySelector('#soundToggle').click());
    await sleep(420);
    const sn = await voiceSnap(page);
    mutedUtterCount = sn.utter.length;
    check('静音测试：点击 #soundToggle 后「音效与语音」关闭（is-on 移除）', sn.soundOn === false, { soundOn: sn.soundOn, title: sn.soundTitle });
    await scrollTop(page);
    await shot('goods-sound-muted-1440.png');
  }
  if (o.seq === 17 && !unmuteAt17) {
    unmuteAt17 = true;
    await page.evaluate(() => document.querySelector('#soundToggle').click());
    await sleep(420);
    const sn = await voiceSnap(page);
    check('语音测试：再次点击 #soundToggle 后「音效与语音」重新开启', sn.soundOn === true, { soundOn: sn.soundOn, title: sn.soundTitle });
  }
}

try {
  /* ---------------- 0. setup / landing ---------------- */
  await ensureAdminLogin(page);
  await waitUi(page, () => { const e = document.querySelector('#view-landing'); return e && !e.hidden && document.querySelectorAll('#difficultyCards .diff-card').length >= 3 && document.querySelectorAll('#timeLimitOptions [data-time-limit]').length === 3; }, undefined, 25000);
  await installVoiceProbe(page);
  const ov0 = await getOverview(page);
  findings.context = { startedAt: new Date().toISOString(), before: { activeSessionId: ov0.activeSessionId || null, activeStatus: ov0.activeSessionStatus || null, activeDiff: ov0.activeSessionDifficulty || null, activeMode: ov0.activeSessionMaterialMode || null, activeTl: ov0.activeSessionTimeLimitMinutes == null ? null : ov0.activeSessionTimeLimitMinutes } };
  log('OVERVIEW-BEFORE', JSON.stringify(findings.context.before));
  // Wait for a clean active state (other agents should be idle now); only abandon if still stuck after 15s.
  let act = ov0.activeSessionId && (ov0.activeSessionStatus === 'Lobby' || ov0.activeSessionStatus === 'Playing') ? ov0.activeSessionId : '';
  if (act) {
    for (let i = 0; i < 15 && act; i++) { await sleep(1000); const o = await getOverview(page); act = o.activeSessionId && (o.activeSessionStatus === 'Lobby' || o.activeSessionStatus === 'Playing') ? o.activeSessionId : ''; }
    if (act) {
      const ab0 = await call(page, 'POST', `/PackSort/api/sessions/${act}/abandon`, {});
      findings.context.before.abandonedStaleActive = { sid: act, status: ab0.status };
      log('ABANDON-STALE', act, ab0.status);
      await sleep(500);
    }
  }
  await scrollTop(page);
  await page.reload ? null : null;
  await sleep(300);
  await ensureAdminLogin(page);
  await waitUi(page, () => { const e = document.querySelector('#view-landing'); return e && !e.hidden && document.querySelectorAll('#difficultyCards .diff-card').length >= 3; }, undefined, 12000);
  await installVoiceProbe(page);

  /* ---------------- 1. landing: select goods + 5 + basic & capture payload ---------------- */
  await selectLanding(page, { mode: 'goods', diff: 'basic', tl: 5 });
  await sleep(450);
  const ls = await readLandingState(page);
  check('Landing 选择：仅商品条码(goods) + 5 分钟 + 基础班 选中态', ls.modeSelected.join() === 'goods' && ls.tlSelected.join() === '5' && ls.diffSelected.join() === 'basic', { mode: ls.modeSelected, tl: ls.tlSelected, diff: ls.diffSelected });
  check('Landing 提示：基础班限时目标 24 单（限时 5 分钟 · 目标 24 单）', /限时 5 分钟/.test(ls.heroTimedBadge || '') && /24/.test(ls.heroTimedBadge || '') && /24/.test(ls.summary || '') && /仅商品条码/.test(ls.summary || ''), { heroTimedBadge: ls.heroTimedBadge, summary: (ls.summary || '').slice(0, 200) });
  await scrollTop(page);
  await shot('goods-landing-selected-hero-1440.png');
  await scrollToEl('#difficultySection', 78);
  await shot('goods-landing-selected-options-1440.png');
  await overflowChecks('Landing');

  await armCreateCapture(page);
  await page.evaluate(() => document.querySelector('#btnStart').click());
  const capOk = await waitUi(page, () => window.__r4create && window.__r4create.length >= 1, undefined, 9000);
  check('点击「开始游戏」发起 POST /PackSort/api/sessions 并收到响应', !!capOk, capOk ? 'captured' : 'no capture');
  const created = await page.evaluate(() => window.__r4create[window.__r4create.length - 1]);
  const payload = JSON.parse(created.body || '{}');
  const cj = created.json || {};
  sid = cj.sessionId || cj.id || (cj.state && cj.state.id) || '';
  key = cj.scannerKey || cj.key || cj.scanKey || '';
  room = cj.roomCode || (cj.state && cj.state.roomCode) || '';
  findings.context.created = { url: created.url, payload, keys: Object.keys(cj), sid, roomLen: (room || '').length, keyLen: (key || '').length };
  check('创建 payload：materialMode="goods" / timeLimitMinutes=5 / difficulty="basic"', payload.materialMode === 'goods' && payload.timeLimitMinutes === 5 && payload.difficulty === 'basic', payload);
  check('创建返回：含 sessionId / roomCode / scannerKey', !!sid && !!room && !!key, { sid, roomLen: (room || '').length, keyLen: (key || '').length });
  const st0 = cj.state || (await getState(page, sid));
  check('创建后 state：status=Lobby、materialMode=goods、timeLimitMinutes=5、totalOrders=24、isTimed=true、deadlineUtc=null', st0.status === 'Lobby' && st0.materialMode === 'goods' && Number(st0.timeLimitMinutes) === 5 && Number(st0.totalOrders) === 24 && st0.isTimed === true && !st0.deadlineUtc, { status: st0.status, mode: st0.materialMode, tl: st0.timeLimitMinutes, total: st0.totalOrders, isTimed: st0.isTimed, deadlineUtc: st0.deadlineUtc, remaining: st0.remainingSeconds });

  /* ---------------- 2. lobby ---------------- */
  const inLobby = await waitUi(page, () => { const e = document.querySelector('#view-lobby'); return e && !e.hidden && document.querySelector('#lobbyOrderCount'); }, undefined, 9000);
  await sleep(600);
  const lob = await readLobby(page);
  const lobAudit = await audit(page);
  findings.context.lobbyOrderHint = await page.evaluate(() => (document.querySelector('#lobbyOrderHint') || {}).innerText.replace(/\s+/g, ' ').trim());
  await scrollTop(page);
  await shot('lobby-goods-timed-1440.png');
  check('Lobby 可见且订单目标=24（lobbyOrderCount / lobbyOrderCount2）', inLobby && lob.view === 'lobby' && lob.orderCount === '24' && (lob.orderCount2 === '24' || lob.orderCount2 == null), { view: lob.view, orderCount: lob.orderCount, orderCount2: lob.orderCount2 });
  check('Lobby 限时说明（#lobbyDiffBanner）：限时 5 分钟 · 目标 24 单 · 扫码端连接成功后才开始计时 · 时间到自动收工结算', /限时 5 分钟/.test(lob.banner || '') && /目标\s*24\s*单/.test(lob.banner || '') && /扫码端连接成功后才开始计时/.test(lob.banner || '') && /时间到自动收工/.test(lob.banner || '') && /目标订单/.test(findings.context.lobbyOrderHint || ''), { banner: (lob.banner || '').slice(0, 240), hint: (findings.context.lobbyOrderHint || '').slice(0, 120) });
  check('Lobby 物料说明：仅商品条码（只显示每单商品条码，其他码不显示；自动核对规格/标签）', /仅商品条码|只显示/.test((lob.materials || '') + (lob.materialSub || '') + (lob.banner || '')) && /商品条码/.test((lob.materialSub || '') + (lob.materials || '') + (lob.banner || '')), { materials: (lob.materials || '').slice(0, 120), materialSub: (lob.materialSub || '').slice(0, 200) });
  check('Lobby goods：无任何条码图（allBarcodeSrcs=0）、无空/破图、无可见 OrderSheet 入口（#btnLobbyOrderSheet 隐藏）、无敏感文本', lobAudit.allBarcodeSrcs.length === 0 && lobAudit.badImgs.length === 0 && lobAudit.orderSheetVisible === 0 && lobAudit.innerLeak.length === 0 && (lob.orderSheet == null || lob.orderSheet.hidden === true), { barcodes: lobAudit.allBarcodeSrcs.length, badImgs: lobAudit.badImgs, visibleLinks: lobAudit.orderSheetVisible, sheet: lob.orderSheet, leak: lobAudit.innerLeak.slice(0, 3) });
  check('Lobby 连接二维码图（data:image/png;base64）已加载、无破图', (lob.imgs || []).some((i) => /^data:image\/png;base64/.test(i.src || '') && i.ok !== false) && (lob.imgs || []).every((i) => i.ok !== false), { imgs: (lob.imgs || []).map((i) => ({ src: (i.src || '').slice(0, 40), ok: i.ok })) });
  await overflowChecks('Lobby');

  /* ---------------- 3. join → Playing ---------------- */
  const jr = await call(page, 'POST', '/PackSort/api/scan/join', { roomCode: room, key });
  check('扫码端 join（POST /PackSort/api/scan/join）成功', jr.status === 200 && jr.data && jr.data.ok !== false, { status: jr.status, ok: jr.data && jr.data.ok });
  const enteredPlaying = await waitUi(page, () => { const e = document.querySelector('#view-playing'); return e && !e.hidden && document.querySelector('#statTimer'); }, undefined, 12000);
  for (let i = 0; i < 24; i++) { st = await getState(page, sid); if (st.status === 'Playing') break; await sleep(180); }
  check('join 后进入 Playing；state.status=Playing、deadlineUtc 已生成（UTC ISO）、remainingSeconds≈300', enteredPlaying && st.status === 'Playing' && !!st.deadlineUtc && !isNaN(Date.parse(st.deadlineUtc)) && Number(st.remainingSeconds) > 285 && Number(st.remainingSeconds) <= 300, { enteredPlaying, status: st.status, deadlineUtc: st.deadlineUtc, remainingSeconds: st.remainingSeconds, serverNowUtc: st.serverNowUtc });
  check('state：totalOrders=24、timeLimitMinutes=5、isTimed=true、timedOut=false、completedOrders=0', Number(st.totalOrders) === 24 && Number(st.timeLimitMinutes) === 5 && st.isTimed === true && st.timedOut === false && Number(st.completedOrders) === 0, { total: st.totalOrders, tl: st.timeLimitMinutes, isTimed: st.isTimed, timedOut: st.timedOut, completed: st.completedOrders });
  await sleep(700);
  await collectVoice(st, 'join', false);

  /* ---------------- 4. Step 1 (awaiting_order): goods barcode only ---------------- */
  await scrollTop(page);
  await sleep(450);
  const o1 = (st.orders || []).find((x) => x.id === st.activeOrderId);
  check('开局 active 订单处于 awaiting_order（#1）', !!o1 && o1.stage === 'awaiting_order' && Number(o1.seq) === 1, o1 ? { seq: o1.seq, stage: o1.stage, sku: o1.sku, goodsBarcode: o1.goodsBarcode } : null);
  // 队列里离屏卡片的条码图是 loading="lazy"：先滚一遍列表触发加载并等全部 complete，再审计（避免把“尚未加载”误判为破图）。
  {
    const ys = await page.evaluate(() => { const list = document.querySelector('#ordersList'); const step = Math.max(120, list.clientHeight - 80); const a = []; for (let y = 0; y <= list.scrollHeight; y += step) a.push(y); return a; });
    for (const y of ys) { await page.evaluate((yy) => { document.querySelector('#ordersList').scrollTop = yy; }, y); await sleep(260); }
    const lazyOk = await waitUi(page, () => [...document.querySelectorAll('#ordersList .order-card img')].every((i) => i.complete), undefined, 7000);
    await sleep(250);
    await page.evaluate(() => { document.querySelector('#ordersList').scrollTop = 0; });
    await sleep(250);
    findings.context.queueLazyLoaded = { steps: ys.length, lazyOk };
  }
  const ui1 = await readUi(page);
  const a1 = await audit(page);
  const allGoodsSrc = (a1.allBarcodeSrcs || []).every((s) => /text=PSSKU/.test(s));
  const step1TextOk = /PRODUCT CODE/.test(ui1.wsText || '') && /商品条码/.test(ui1.wsText || '') && /请用扫码端扫描下方商品条码接单|扫描下方商品条码|扫商品条码接单/.test(ui1.wsText || '') && /SKU · |PSSKU:/.test((ui1.wsText || '') + (ui1.wsBarcodes.urls > 0 ? 'PSSKU:' : '')) && /先扫/.test(ui1.wsText || '');
  check('Step1 主区：显示商品条码图（goodsBarcodeUrl → /PackSort/Barcode?text=PSSKU…），文案含「商品条码 · PRODUCT CODE」「先扫商品条码」「请用扫码端扫描下方商品条码接单」', ui1.wsBarcodes.imgs >= 1 && ui1.wsBarcodes.urls >= 1 && step1TextOk && (o1.goodsBarcodeUrl || '').includes('PSSKU'), { wsBc: ui1.wsBarcodes, wsText: (ui1.wsText || '').slice(0, 420), goodsBarcode: o1.goodsBarcode, goodsBarcodeUrl: o1.goodsBarcodeUrl });
  check('Step1 DOM 全部条码图：仅商品条码 PSSKU（无 PSORD / PSSPEC / PSLABEL / PSNUM；无空 src / 无破图 / 无空图）', a1.barcodeImgs >= 1 && allGoodsSrc && a1.nonGoodsBarcodeSrcs.length === 0 && a1.badImgs.length === 0 && a1.emptySrcImgs === 0 && a1.noSrcImgs === 0, { barcodeImgs: a1.barcodeImgs, goodsImgs: a1.goodsBarcodeImgs, nonGoods: a1.nonGoodsBarcodeSrcs, badImgs: a1.badImgs, emptySrcImgs: a1.emptySrcImgs, noSrcImgs: a1.noSrcImgs, imgs: a1.imgCount });
  check('Step1 innerText/HTML 无其他码明文（PSORD/PSPEC/PSLABEL/PSNUM）且无敏感数字码泄漏', a1.innerLeak.length === 0 && a1.htmlLeak.length === 0, { innerLeak: a1.innerLeak.slice(0, 6), htmlLeak: a1.htmlLeak.slice(0, 6) });
  check('Step1 订单队列 24 张卡片条码全部为商品条码（无订单条码，无空 src；滚过列表后 24 张全部加载成功 ok=true、无破图）', ui1.orderCardsN === 24 && ui1.orderCardImgs.length === 24 && ui1.orderCardImgs.every((i) => /text=PSSKU/.test(i.src) && i.ok === true), { cards: ui1.orderCardsN, imgs: ui1.orderCardImgs.length, bad: ui1.orderCardImgs.filter((i) => !(/text=PSSKU/.test(i.src) && i.ok === true)).slice(0, 3), lazy: findings.context.queueLazyLoaded });
  check('Step1 无可见 OrderSheet 打印条码页入口（#railOrderSheet 隐藏）、无规格条码/标签条码占位卡（主区仅商品条码，队列仅商品条码卡）', ui1.sheet && ui1.sheet.hidden === true && a1.orderSheetVisible === 0 && (ui1.barcodeCards || []).length === 0 && ui1.goodsCardImgs.length === 24 && /实体|仅商品条码/.test((ui1.wsText || '') + (ui1.cardTexts || []).join(' ')), { sheet: ui1.sheet, visibleLinks: a1.orderSheetVisible, barcodeCards: ui1.barcodeCards, goodsCardImgs: ui1.goodsCardImgs.length });
  {
    const qg = await queueGeo();
    findings.context.queueGeo = { '1440-goods-24': qg };
    check('订单队列布局（P0 修复）：24 张卡每张完整高度 >100px、相邻卡不重叠、卡片不压缩（flex-shrink=0）、#ordersList 可纵向滚动', qg.n === 24 && qg.minH > 100 && qg.overlaps === 0 && qg.flexShrink === '0' && qg.canScrollY === true && qg.overflowY === 'auto', qg);
    const qa = await page.evaluate(() => { const list = document.querySelector('#ordersList'); const out = []; const step = Math.max(100, list.clientHeight - 80); for (let y = 0; y <= list.scrollHeight; y += step) { list.scrollTop = y; out.push({ y: list.scrollTop, cards: [...list.querySelectorAll(':scope > .order-card')].filter((c) => { const r = c.getBoundingClientRect(), lr = list.getBoundingClientRect(); return r.bottom > lr.top + 4 && r.top < lr.bottom - 4; }).length }); } list.scrollTop = 0; return out; });
    findings.context.queueScroll = qa;
    check('订单队列可滚到底：滚动位置覆盖 0..scrollHeight，每个位置均有完整卡片可见（不重叠、不被裁切在 panel 外）', qa.length >= 3 && qa[qa.length - 1].y > qa[0].y && qa.every((s) => s.cards >= 1), qa);
  }
  check('Playing 顶栏：物料徽标=仅商品条码、限时 5 分钟徽标、倒计时标签=限时剩余', /仅商品条码|商品条码/.test(ui1.shift.mode || '') && /限时 5 分钟/.test(ui1.timedBadge || '') && /限时剩余|剩余/.test(ui1.shift.timerLabel || ''), { mode: ui1.shift.mode, timedBadge: ui1.timedBadge, timerLabel: ui1.shift.timerLabel, stats: ui1.shift.stats });
  check('Playing 顶栏统计六项齐全（倒计时/进度/计件/扣款/事件奖励/净收入）', ui1.shift.stats.length === 6 && ui1.shift.stats.every((s) => s != null && String(s).length > 0), ui1.shift.stats);
  check('Playing 顶栏 1440 不溢出（shift-strip scrollWidth <= clientWidth）、页面无横向滚动', ui1.shift.topbarScrollW && ui1.shift.topbarScrollW.sw <= ui1.shift.topbarScrollW.cw + 1 && (await overflowOf()).docW <= 1441, { strip: ui1.shift.topbarScrollW, doc: await overflowOf() });
  check('AI 面板/声音按钮「语音播报」可感知提示：AI 面板含语音播报标识，sound 按钮 title/aria 含「音效与语音」', /语音播报/.test(ui1.aiText || '') && /音效与语音/.test((await voiceSnap(page)).soundTitle || ''), { aiText: (ui1.aiText || '').slice(0, 140), soundTitle: (await voiceSnap(page)).soundTitle });
  const tA = parseClock(ui1.shift.stats[0]);
  await shot('goods-playing-step1-1440.png');
  const tA0 = parseClock((await readUi(page)).shift.stats[0]);
  await sleep(2100);
  const ui1b = await readUi(page);
  const tB = parseClock(ui1b.shift.stats[0]);
  check('倒计时格式 mm:ss、初始 < 05:00 且 > 00:00、约 2 秒后在走（tick 间隔 1–4 秒）', /^\d{2}:\d{2}$/.test(ui1.shift.stats[0] || '') && tA !== null && tA > 0 && tA <= 300 && tA0 !== null && tB !== null && tA0 - tB >= 1 && tA0 - tB <= 4, { first: ui1.shift.stats[0], atShot: tA, t0: tA0, after2s: ui1b.shift.stats[0], tB });
  check('限时开始但未进入紧迫态（剩余 > 30s 时无 is-urgent）', !/is-urgent/.test(ui1.timerCls || '') && !/is-urgent/.test(ui1b.timerCls || ''), { cls: ui1b.timerCls });
  await sleep(700);
  // scroll to orders queue for a second evidence shot
  await scrollToEl('#ordersList', 150);
  await shot('goods-playing-step1-queue-1440.png');
  await page.evaluate(() => { const l = document.querySelector('#ordersList'); l.scrollTop = Math.round((l.scrollHeight - l.clientHeight) / 2); });
  await sleep(450);
  await shot('goods-playing-step1-queue-scrolled-1440.png');
  await page.evaluate(() => { const l = document.querySelector('#ordersList'); if (l) l.scrollTop = 0; });
  await scrollTop(page);

  /* ---------------- 5. order loop (goods single action) ---------------- */
  let guard = 0;
  while (guard++ < 110) {
    st = await getState(page, sid);
    if (st.status !== 'Playing') break;
    const o = (st.orders || []).find((x) => x.id === st.activeOrderId);
    if (!o) { check('Playing 中存在 active 订单', false, { activeOrderId: st.activeOrderId }); break; }
    if (o.stage !== 'awaiting_order') { check('goods 正常流程只应出现 awaiting_order / awaiting_numeric，实际 #' + o.seq + '=' + o.stage, false, { stage: o.stage }); break; }

    /* reload-baseline test at order #3 awaiting_order */
    if (Number(o.seq) === 3 && !reloaded) {
      reloaded = true;
      await page.goto(BASE + '/PackSort?session=' + sid);
      const backPlaying = await waitUi(page, () => { const e = document.querySelector('#view-playing'); return e && !e.hidden && document.querySelector('#statTimer'); }, undefined, 16000);
      await sleep(1100);
      await installVoiceProbe(page);
      await sleep(900);
      const stR = await getState(page, sid);
      const snapR = await voiceSnap(page);
      const uiR = await readUi(page);
      const evLogs = (snapR.log || []).filter((x) => /^ev:/.test(x.key || ''));
      reloadBaseline = { status: stR.status, maxSeq: Math.max(0, ...(stR.events || []).map((e) => e.seq || 0)), evLogs: evLogs.map((x) => x.key), utter: snapR.utter.length, timer: uiR.shift.stats[0], timerLabel: uiR.shift.timerLabel, badge: uiR.timedBadge };
      voice.baseSeq = reloadBaseline.maxSeq;
      check('刷新恢复（?session= 重载，第 3 单等待接单）：直接回到 Playing，未跳 Lobby/landing', backPlaying && uiR.view === 'playing' && stR.status === 'Playing', { backPlaying, view: uiR.view, status: stR.status });
      check('刷新恢复：顶栏倒计时按 state 恢复继续走、限时剩余/徽标仍在', /限时剩余|剩余/.test(uiR.shift.timerLabel || '') && /限时 5 分钟/.test(uiR.timedBadge || '') && parseClock(uiR.shift.stats[0]) !== null && parseClock(uiR.shift.stats[0]) <= 300, { timer: uiR.shift.stats[0], label: uiR.shift.timerLabel, badge: uiR.timedBadge });
      check('刷新基线：以当前最大事件 seq 为基线，历史 AI 事件不重读（无 ev: 日志、utter=0）', evLogs.length === 0 && snapR.utter.length === 0, reloadBaseline);
      const aR = await audit(page);
      check('刷新恢复：Step1 仍仅商品条码（仅 PSSKU，无其他码/破图/空图/可见 OrderSheet 入口）', aR.nonGoodsBarcodeSrcs.length === 0 && aR.badImgs.length === 0 && aR.emptySrcImgs === 0 && aR.orderSheetVisible === 0 && (aR.allBarcodeSrcs || []).length > 0 && (aR.allBarcodeSrcs || []).every((s) => /text=PSSKU/.test(s)), { barcodes: (aR.allBarcodeSrcs || []).length, nonGoods: aR.nonGoodsBarcodeSrcs, empty: aR.emptySrcImgs, visibleLinks: aR.orderSheetVisible });
      voice.seen[o.seq] = false;
    }

    if (Number(o.seq) === 8 && !midShot) {
      midShot = true;
      await sleep(650);
      const ui8 = await readUi(page);
      const inc = ui8.incCards || [];
      check('AI 突发事件（第 8 单·临时新规 bulletin 生效）：AI 面板出现进行中事件卡（kind=bulletin、临时新规/加贴标签、达成奖励），带「语音播报」标识', inc.some((c) => c.kind === 'bulletin' && /临时新规/.test(c.text || '') && /达成奖励/.test(c.text || '')) && /进行中/.test(ui8.aiText || '') && /事件奖励/.test(ui8.aiText || '') && /语音播报/.test(ui8.aiText || ''), { incCards: inc.slice(0, 3), incHist: (ui8.incHist || []).slice(0, 3), aiText: (ui8.aiText || '').slice(0, 260) });
      await scrollTop(page);
      await shot('goods-playing-ai-bulletin-1440.png');
    }

    /* the AI event triggered at the end of order 16 must arrive while muted; order 17's bonus after unmute */
    await beforeComplete(o);
    const raw = o.goodsBarcode || ('PSSKU:' + o.sku);
    const r = await doAction({ type: 'scan', rawCode: raw });
    const evs = (r.data && r.data.events || []).map((e) => e.type + (e.seq ? '#' + e.seq : ''));
    check('扫商品条码 #' + o.seq + '（' + raw + '）→ 200 ok，state 推进（' + (o.numericFields && o.numericFields.length ? 'awaiting_numeric' : 'done/下一单') + '）', r.status === 200 && r.data && r.data.ok === true, { status: r.status, ok: r.data && r.data.ok, events: evs, message: r.data && r.data.message });
    await sleep(170);
    st = await getState(page, sid);
    await collectVoice(st, 'scan#' + o.seq, muteAt16 && !unmuteAt17);

    let cur = (st.orders || []).find((x) => x.id === st.activeOrderId);
    if (st.status === 'Playing' && cur && cur.id === o.id) {
      if (cur.stage === 'awaiting_numeric') {
        await numericStep(cur, 'scan#' + o.seq);
        cur = (st.orders || []).find((x) => x.id === st.activeOrderId);
      } else {
        check('扫商品条码 #' + o.seq + ' 后订单状态合法（awaiting_numeric 或已完成）', false, { stage: cur.stage });
      }
    }
    if (st.status === 'Finished') break;
    // after each order: make sure bar-code invariant still holds (cheap DOM audit every 4 orders)
    if (Number(o.seq) % 4 === 0) {
      const aN = await audit(page);
      check('累计完成 ' + Number(o.seq) + ' 单后：DOM 条码仍全为商品码 PSSKU（无 PSORD/PSSPEC/PSLABEL/PSNUM、无破图/空图）', aN.nonGoodsBarcodeSrcs.length === 0 && aN.badImgs.length === 0 && aN.emptySrcImgs === 0 && (aN.allBarcodeSrcs || []).every((s) => /text=PSSKU/.test(s)), { barcodes: (aN.allBarcodeSrcs || []).length, nonGoods: aN.nonGoodsBarcodeSrcs, bad: aN.badImgs.length, empty: aN.emptySrcImgs });
    }
  }

  /* ---------------- 6. finished (24/24, normal) ---------------- */
  check('goods 24 单全部完成后 state：status=Finished（未超时）', st.status === 'Finished' && st.timedOut === false && Number(st.completedOrders) === 24, { status: st.status, timedOut: st.timedOut, completed: st.completedOrders, total: st.totalOrders });
  const aiEvs = (st.events || []).filter((e) => AI_TYPES.includes(e.type)).sort((a, b) => a.seq - b.seq);
  const alerts = aiEvs.filter((e) => e.type === 'event_alert');
  const bonuses = aiEvs.filter((e) => e.type === 'event_bonus');
  const fails = aiEvs.filter((e) => e.type === 'event_fail');
  check('AI 事件：本局按计划触发 2 次 event_alert（bulletin@#8、rush@#17）', alerts.length === 2, alerts.map((e) => ({ seq: e.seq, title: e.title, orderSeq: e.orderSeq })));
  check('AI 事件：2 次事件奖励到账（event_bonus × 2，无 event_fail）', bonuses.length === 2 && fails.length === 0 && Number(st.eventBonus) > 0, { bonuses: bonuses.map((e) => ({ seq: e.seq, title: e.title, amount: e.amount })), fails: fails.map((e) => e.title), eventBonus: st.eventBonus, eventCount: st.eventCount });
  {
    const spoken = voice.records.filter((r) => !r.muted);
    const muted = voice.records.filter((r) => r.muted);
    check('语音播报：所有非静音 AI 事件均经 PS.voice.speakEvent 真实朗读（spoken=true, utter 文本=事件标题+文案）', spoken.length >= 3 && spoken.every((r) => r.entry && r.entry.spoken === true && r.entry.deduped === false) && spoken.filter((r) => r.ctx === 'after-reload').length >= 0, spoken.map((r) => ({ seq: r.seq, type: r.type, ctx: r.ctx, spoken: r.entry && r.entry.spoken, ms: r.ms })));
    void spoken;
    check('静音的 AI 事件（第 17 单 rush 的 event_alert）：有调用记录但被 sound 开关拦截（reason=muted），utter 未增加', muted.length === 1 && muted[0].entry && muted[0].entry.spoken === false && muted[0].entry.reason === 'muted' && muted[0].utterCount === mutedUtterCount, { muted: muted.map((r) => ({ seq: r.seq, type: r.type, entry: r.entry, utterCount: r.utterCount })), mutedUtterCount, totalRecords: voice.records.length });
    check('静音解除后：下一条 AI 事件（第 17 单 rush 的 event_bonus）恢复朗读（spoken=true，utter 增加）', spoken.some((r) => r.type === 'event_bonus' && r.seq > (muted[0] ? muted[0].seq : 0) && r.entry && r.entry.spoken === true && r.utterCount > mutedUtterCount), spoken.filter((r) => r.type === 'event_bonus').map((r) => ({ seq: r.seq, ctx: r.ctx, spoken: r.entry && r.entry.spoken, utterCount: r.utterCount })));
    const allVoiceSeqs = new Set(voice.records.map((r) => r.seq));
    check('语音调用与 AI 事件一一对应：每个 event_alert/event_bonus/event_fail 的 seq 都有对应 __psVoiceLog 记录（无遗漏/无重复）', aiEvs.every((e) => allVoiceSeqs.has(e.seq)) && voice.records.length === aiEvs.length, { aiSeqs: aiEvs.map((e) => e.seq + ':' + e.type), records: voice.records.map((r) => r.seq + ':' + r.type + ':' + r.ctx) });
    findings.context.voice = { records: voice.records.map((r) => ({ seq: r.seq, type: r.type, title: r.title, ctx: r.ctx, entry: r.entry, utterCount: r.utterCount, utterLast: r.utterLast })), mutedUtterCount, probeMode: voice.records[0] && voice.records[0].mode };
  }
  const finOk = await waitUi(page, () => { const e = document.querySelector('#view-finished'); return e && !e.hidden; }, undefined, 14000);
  check('前端自动切换到 Finished 视图（#view-finished 可见）', !!finOk, finOk);
  await sleep(1500);
  const fin = await readFinish(page);
  const finAudit = await audit(page);
  const stF = await getState(page, sid);
  findings.context.finishState = { status: stF.status, timedOut: stF.timedOut, completed: stF.completedOrders, total: stF.totalOrders, earned: stF.earned, eventBonus: stF.eventBonus, deducted: stF.deducted, net: stF.net, eventCount: stF.eventCount };

  check('Finished 限时徽章：显示「限时 5 分钟」', /限时 5 分钟/.test(fin.timedBadge || ''), { badge: fin.timedBadge });
  check('Finished 正常完成文案：标题含「收工」且非超时文案（不含「时间到」），副标题显示完成 24 / 24 单', /收工|完成/.test(fin.headline || '') && !/时间到/.test((fin.headline || '') + (fin.sub || '')) && /24\s*\/\s*24/.test((fin.sub || '') + ' ' + (fin.kpis || []).join(' ')), { headline: fin.headline, sub: fin.sub });
  check('Finished KPI：计件订单 24 / 24、准确率 100%、耗时与限时徽章正常', /24\s*\/\s*24/.test((fin.kpis || []).join(' ')) && (fin.kpis || []).some((k) => /100%/.test(k)) && (fin.kpis || []).some((k) => /耗时|用时/.test(k)), { kpis: fin.kpis });
  check('Finished 账目：earned / eventBonus / deducted / net 与 state 一致（净收入=计件+事件奖励−扣款）', (fin.earned || '').includes(fmtMoney(stF.earned)) && (fin.eventBonus || '').includes(fmtMoney(stF.eventBonus)) && (fin.deduction || '').includes(fmtMoney(stF.deducted)) && (fin.net || '').includes(fmtMoney(stF.net)) && Math.abs((stF.earned + stF.eventBonus - stF.deducted) - stF.net) < 0.005, { earned: fin.earned, eventBonus: fin.eventBonus, deduction: fin.deduction, net: fin.net, stF: findings.context.finishState });
  check('Finished 账目明细：显示事件奖励流水（event_bonus 入账）与扣款/计件行', /事件奖励/.test((fin.eventRow || '') + (fin.ledger || []).join(' ')) && (fin.eventCount || '').includes(String(stF.eventCount || 2)) && (fin.ledger || []).some((x) => /事件奖励|奖励/.test(x)) && (fin.ledger || []).some((x) => /计件|订单收入|基础计件/.test(x)), { eventRow: fin.eventRow, eventCount: fin.eventCount, eventBonus: fin.eventBonus, ledger: (fin.ledger || []).slice(0, 8) });
  {
    const rawRows = await page.evaluate(() => [...document.querySelectorAll('#finishOrderList > *')].map((e) => ({ cls: e.className || '', text: e.innerText.replace(/\s+/g, ' ').trim().slice(0, 160) })));
    const headRows = rawRows.filter((r) => !/物品\s*\/\s*订单|规格.*净计件/.test(r.text));
    const orderRows = headRows.map((r) => r.text);
    findings.context.finishOrderRows = { n: orderRows.length, sample: orderRows.slice(0, 3) };
    check('Finished 订单记录：数据行 24 行全部为正常完成单（无「超时未完成」、无 Expired；表头行已剔除）', orderRows.length === 24 && orderRows.every((t) => !/超时未完成|Expired/.test(t)) && (stF.orders || []).every((o) => o.status !== 'Expired' && Number(o.seq) > 0), { n: orderRows.length, rawN: rawRows.length, sample: orderRows.slice(0, 2), expiredState: (stF.orders || []).filter((o) => o.status === 'Expired').length });
  }
  check('Finished goods：全 DOM 条码图均为商品码 PSSKU（≥24 张：订单记录每单商品码；可能另有隐藏 playing 视图残留的商品码）、无 PSORD/PSSPEC/PSLABEL/PSNUM、无破图、无敏感码泄漏、无可见 OrderSheet 打印入口（#btnFinishOrderSheet 隐藏）', finAudit.nonGoodsBarcodeSrcs.length === 0 && (finAudit.allBarcodeSrcs || []).length >= 24 && (finAudit.allBarcodeSrcs || []).every((s) => /text=PSSKU/.test(s)) && finAudit.badImgs.length === 0 && finAudit.orderSheetVisible === 0 && finAudit.innerLeak.length === 0 && (fin.buttons || []).every((b) => b.id !== '#btnFinishOrderSheet' || b.hidden === true), { barcodes: (finAudit.allBarcodeSrcs || []).length, goodsVisible: finAudit.goodsBarcodeImgs, nonGoods: finAudit.nonGoodsBarcodeSrcs, bad: finAudit.badImgs, visibleLinks: finAudit.orderSheetVisible, leak: finAudit.innerLeak.slice(0, 3), buttons: fin.buttons });
  check('Finished 按钮：「再来一班」与「回首页」可见', (fin.buttons || []).some((b) => b.id === '#btnPlayAgain' && !b.hidden) && (fin.buttons || []).some((b) => b.id === '#btnFinishHome' && !b.hidden), fin.buttons);

  /* finish leaderboard */
  const lbApiRes = await call(page, 'GET', '/PackSort/api/leaderboard?timeLimit=5&difficulty=basic&limit=10');
  const lbApi = lbApiRes.data || {};
  const apiRows = lbApi.rows || [];
  const myRow = apiRows.find((r) => r.sessionId === sid) || null;
  const myRank = myRow ? Number(myRow.rank) : 0;
  const finLbRows = await page.evaluate(() => [...document.querySelectorAll('#finishLbPanel .flb-row')].map((e) => ({ cls: e.className, text: e.innerText.replace(/\s+/g, ' ').trim().slice(0, 170) })));
  findings.context.finishLeaderboard = { api: { total: lbApi.total, myRank: lbApi.myRank, row: myRow }, pill: fin.lb.pill, txt: (fin.lb.txt || '').slice(0, 420), rows: finLbRows };
  check('Finished 限时榜面板可见（timed 才显示，非 hidden）', fin.lb.panelHidden === false && fin.lb.pill != null, { hidden: fin.lb.panelHidden, pill: fin.lb.pill });
  check('Finished 限时榜调用 /api/leaderboard?timeLimit=5&difficulty=basic：本局在 5 分钟榜·基础班中有名次（row.rank=' + myRank + '）', lbApiRes.status === 200 && !!myRow && myRank > 0 && Number(lbApi.timeLimit) === 5 && lbApi.difficulty === 'basic', { status: lbApiRes.status, total: lbApi.total, myRank: lbApi.myRank, apiMyRank: myRank, net: myRow && myRow.net, orders: myRow && (myRow.completedOrders + '/' + myRow.totalOrders) });
  check('Finished 限时榜名次展示：「' + (myRank || '?') + ' 分钟榜 · 基础班 第 ' + myRank + ' 名」+「共 ' + (lbApi.total || '?') + ' 人上榜」+ pill「第 ' + myRank + ' 名」', (fin.lb.txt || '').includes('5 分钟榜 · 基础班 第 ' + myRank + ' 名') && (fin.lb.txt || '').includes('共 ' + lbApi.total + ' 人上榜') && fin.lb.pill === '第 ' + myRank + ' 名' && (fin.lb.txt || '').includes(fmtMoney(myRow && myRow.net)) && (fin.lb.txt || '').includes('完成 ' + (myRow && myRow.completedOrders) + '/' + (myRow && myRow.totalOrders) + ' 单'), { pill: fin.lb.pill, txt: (fin.lb.txt || '').slice(0, 360) });
  {
    const top3 = apiRows.slice(0, 3);
    const topOk = finLbRows.length === top3.length && top3.every((r, i) => finLbRows[i] && finLbRows[i].text.includes(r.player) && finLbRows[i].text.includes(fmtMoney(r.net)) && finLbRows[i].text.includes(r.completedOrders + '/' + r.totalOrders) && new RegExp('is-top' + (i + 1)).test(finLbRows[i].cls));
    check('Finished 限时榜 Top 3 行与 API 一致（名次样式 is-top1/2/3、玩家、净收入、完成单数）', topOk, { top3: top3.map((r) => ({ rank: r.rank, player: r.player, net: r.net, orders: r.completedOrders + '/' + r.totalOrders })), ui: finLbRows });
    const expectMe = top3.map((r) => !!(r.isMe || r.sessionId === sid));
    check('Finished 限时榜 Top 3 的「我」标记与 API isMe / 本局 sessionId 一致（isMe=当前登录玩家，故同玩家多班上榜都可带「我」）', topOk && finLbRows.every((row, i) => /is-me/.test(row.cls) === expectMe[i] && (row.text.includes('我') === expectMe[i])), { expectMe, ui: finLbRows.map((r) => r.cls + ' :: ' + r.text.slice(0, 70)) });
    if (myRank > 0 && myRank <= 3) {
      check('Finished 限时榜本局在 Top 3（第 ' + myRank + ' 名）：对应行高亮 .is-me + 「我」+ 净收入 ' + fmtMoney(myRow.net) + ' + 24/24', finLbRows.some((r, i) => i === myRank - 1 && /is-me/.test(r.cls) && r.text.includes('我') && r.text.includes(fmtMoney(myRow.net)) && r.text.includes('24/24')), finLbRows.map((r) => r.cls + ' :: ' + r.text.slice(0, 80)));
    } else {
      check('Finished 限时榜：本局第 ' + myRank + ' 名（不在 Top 3），面板正确展示「' + (myRank || '?') + ' 分钟榜 · 基础班 第 ' + myRank + ' 名」且 Top 3 仍按 API 列出', myRank > 3 && (fin.lb.pill || '') === '第 ' + myRank + ' 名' && finLbRows.length === top3.length, { myRank, pill: fin.lb.pill, topN: finLbRows.length });
    }
  }
  await scrollTop(page);
  await shot('timed-finished-normal-1440.png');
  await scrollToEl('#finishLbPanel', 96);
  await shot('timed-finished-normal-lb-1440.png');
  await scrollToEl('#finishOrderList', 170);
  await shot('timed-finished-normal-orders-1440.png');
  await scrollToEl('#finishLedger', 170);
  await shot('timed-finished-normal-ledger-1440.png');
  await overflowChecks('Finished(1440)');

  /* ---------------- 7. Play Again → same config ---------------- */
  await armCreateCapture(page);
  await waitUi(page, () => { const b = document.querySelector('#btnPlayAgain'); return b && b.getClientRects().length; }, undefined, 4000);
  await page.evaluate(() => { const b = document.querySelector('#btnPlayAgain'); if (b) b.click(); });
  const cap2 = await waitUi(page, () => window.__r4create && window.__r4create.length >= 1, undefined, 10000);
  const created2 = await page.evaluate(() => window.__r4create ? window.__r4create[window.__r4create.length - 1] : null);
  const p2 = created2 ? JSON.parse(created2.body || '{}') : {};
  const c2 = (created2 && created2.json) || {};
  const sid2 = c2.sessionId || c2.id || (c2.state && c2.state.id) || '';
  findings.context.playAgain = { captured: !!cap2, payload: p2, sid2, status: (c2.state || c2 || {}).status };
  check('「再来一班」创建 payload 保持原配置：difficulty=basic / materialMode=goods / timeLimitMinutes=5', !!cap2 && p2.difficulty === 'basic' && p2.materialMode === 'goods' && p2.timeLimitMinutes === 5 && !!sid2, p2);
  const inLobby2 = await waitUi(page, () => { const e = document.querySelector('#view-lobby'); const c = document.querySelector('#lobbyOrderCount'); return !!(e && !e.hidden && c && c.innerText.trim() === '24'); }, undefined, 10000);
  await sleep(650);
  const lob2 = await readLobby(page);
  const st2 = await getState(page, sid2);
  const lobHint2 = await page.evaluate(() => (document.querySelector('#lobbyOrderHint') || {}).innerText || '');
  check('「再来一班」回到 Lobby：限时 5 分钟·目标 24 单（lobbyOrderCount=24、#lobbyDiffBanner 含「限时 5 分钟 · 目标 24 单」「扫码端连接成功后才开始计时」）、state timeLimitMinutes=5 / totalOrders=24 / materialMode=goods', inLobby2 && lob2.orderCount === '24' && /限时 5 分钟/.test(lob2.banner || '') && /目标\s*24\s*单/.test(lob2.banner || '') && /扫码端连接成功后才开始计时/.test(lob2.banner || '') && Number(st2.timeLimitMinutes) === 5 && Number(st2.totalOrders) === 24 && st2.materialMode === 'goods', { orderCount: lob2.orderCount, banner: (lob2.banner || '').slice(0, 200), hint: (lobHint2 || '').slice(0, 140), flow: (lob2.flow || '').slice(0, 120), st2: { tl: st2.timeLimitMinutes, total: st2.totalOrders, mode: st2.materialMode, status: st2.status } });
  await scrollTop(page);
  await shot('lobby-goods-timed-playagain-1440.png');
  const ab2 = await call(page, 'POST', `/PackSort/api/sessions/${sid2}/abandon`, {});
  check('清理「再来一班」测试对局（abandon 成功，active 不被占用）', ab2.status === 200 && (!ab2.data || ab2.data.ok !== false), { status: ab2.status, data: ab2.data && (ab2.data.ok != null ? { ok: ab2.data.ok } : null) });
  await sleep(400);

  /* ---------------- 8. back home: leaderboard + history reflect the round ---------------- */
  await page.goto(BASE + '/PackSort');
  await ensureAdminLogin(page);
  await waitUi(page, () => { const e = document.querySelector('#view-landing'); return e && !e.hidden && document.querySelectorAll('#difficultyCards .diff-card').length >= 3; }, undefined, 15000);
  await sleep(500);
  await waitLbSettled(page, 8000);
  await page.evaluate(() => { const b = document.querySelector('#leaderboardFilters [data-lb-diff="basic"]'); if (b) b.click(); });
  await sleep(500);
  await waitLbSettled(page, 8000);
  await sleep(400);
  await compareLeaderboard(page, 5, 'basic', check, '回首页后：5 分钟榜 · 基础班 UI 行与 /api/leaderboard 一致');
  const lbUi = await readLb(page);
  const meUi = lbUi.rows.find((r) => r.sid === sid) || null;
  if (myRow) {
    check('回首页排行榜：本局行高亮「我」（.is-me + 我 标签）并标出基础班 / 仅商品条码 / 限时 5 分钟徽标', !!meUi && /is-me/.test(meUi.cls) && meUi.meTag === true && /基础班/.test(meUi.tags || '') && /商品条码/.test(meUi.tags || '') && /5 分钟/.test(meUi.tags || '') && (myRank > 3 || /is-top/.test(meUi.cls)), { meUi, tags: meUi && meUi.tags });
    check('回首页排行榜：本局行数据 = state（净收入 ' + fmtMoney(stF.net) + '、完成 24/24、准确率 100%、评级 ' + myRow.grade + '）', !!meUi && meUi.net === fmtMoney(myRow.net) && meUi.orders === '24/24' && Math.abs(myRow.net - stF.net) < 0.005 && Number(myRow.completedOrders) === 24 && String(meUi.extra || '').includes(myRow.grade || '') && /100%/.test(meUi.extra || ''), { meUi, myRow: { net: myRow.net, orders: myRow.completedOrders + '/' + myRow.totalOrders, grade: myRow.grade, accuracyPct: myRow.accuracyPct } });
  } else {
    check('回首页排行榜：本局未进前 10（rank>10），summary 显示我的名次「' + (lbUi.summary || '') + '」', (lbUi.summary || '').includes('我的名次：#') && (lbUi.summary || '').includes('共 ' + lbApi.total + ' 人上榜'), { summary: lbUi.summary, total: lbApi.total });
  }
  await scrollTop(page);
  await scrollToEl('#leaderboardSection', 84);
  await shot('landing-leaderboard-after-round-1440.png');
  await scrollToEl('#historyBody', 130);
  await shot('landing-history-timed-1440.png');
  {
    const histRows = await page.evaluate(() => [...document.querySelectorAll('#historyBody .hist-row')].map((e) => ({ cls: e.className, diff: e.getAttribute('data-diff'), mode: e.getAttribute('data-mode'), text: e.innerText.replace(/\s+/g, ' ').trim().slice(0, 200), timed: (e.querySelector('.hist-timed') || {}).innerText || '', timeout: !!e.querySelector('.hist-timeout') })));
    const ov = await getOverview(page);
    const rounds = (ov.history && ov.history.recentRounds) || ov.recentRounds || [];
    findings.context.history = { rows: histRows.slice(0, 3), roundKeys: rounds[0] ? Object.keys(rounds[0]) : [], rounds: rounds.slice(0, 3) };
    const round = rounds.find((r) => r.sessionId === sid || r.id === sid || r.sessionId === sid2) || null;
    check('历史战绩 DOM：最新行含「限时 5 分钟」徽章、基础班、仅商品条码，且无「超时」小标（正常完成）', histRows.length >= 1 && /限时 5 分钟/.test(histRows[0].timed || histRows[0].text || '') && /基础班/.test(histRows[0].text || '') && /商品条码/.test(histRows[0].text || '') && histRows[0].timeout === false, histRows.slice(0, 2));
    const roundOk = round ? (Number(round.timeLimitMinutes) === 5 && round.timedOut === false && (Number(round.completedOrders) === 24 || round.net == null || Math.abs(Number(round.net) - stF.net) < 0.005)) : false;
    check('历史战绩 API（overview.recentRounds）：本局行 timeLimitMinutes=5、timedOut=false(无超时)、净收入/完成单与结算一致', !!round && roundOk, { round: round && { timeLimitMinutes: round.timeLimitMinutes, timedOut: round.timedOut, completedOrders: round.completedOrders, net: round.net }, roundKeys: rounds[0] ? Object.keys(rounds[0]) : [] });
    check('历史战绩：本局为限时单，历史区共 ' + histRows.length + ' 条；「限时 5 分钟」徽章只出现在限时行', histRows.filter((r) => /限时/.test(r.timed || '')).length >= 1 && histRows.every((r) => /限时/.test(r.timed || '') || !/限时 \d+ 分钟/.test(r.text || '')), { n: histRows.length, timedRows: histRows.filter((r) => /限时/.test(r.timed || '')).length });
  }
  await overflowChecks('Landing(after round)');

  findings.context.voiceSummary = { records: voice.records.map((r) => ({ seq: r.seq, type: r.type, title: r.title, ctx: r.ctx, spoken: r.entry && r.entry.spoken, reason: r.entry && r.entry.reason, deduped: r.entry && r.entry.deduped, text: r.entry && r.entry.text })), mutedUtterCount, reloadBaseline };
  save({ context: findings.context });
  process.exit(findings.failed ? 2 : 0);
} catch (e) {
  log('EXCEPTION', e && e.stack || e);
  findings.exception = String(e && e.stack || e);
  save({ context: findings.context, voice: voice.records });
  process.exit(3);
}
