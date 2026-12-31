/* R4 display E2E — timed-out path (goods + 5min + basic, 1440x900, real Chromium via ego-browser task space).
   Flow: UI creates goods/5/basic → join → complete 7 orders (PSSKU single action; numeric orders via numeric action)
   → order #8 active (bulletin alert event exists) → move DB DeadlineUtc to now+14s (backend live-reconciles DB deadline)
   → reload ?session=<sid> (countdown restored, baseline = current max event seq → old alert NOT re-read)
   → wait for countdown to hit 00:00 & auto-refresh → Playing → Finished (timedOut) → verify:
     timed badge, timeout copy, grade copy (no "通关"), Expired order rows, ledger (event_fail/settled), finish leaderboard
     (ranked or unranked, consistent with API rows.find(sessionId)), Play Again same config, landing leaderboard/history
     (timed 5-min badge + 超时 tag), recentRounds.timedOut, no overflow.
   Also verifies the "ranked" finish-leaderboard presentation via ?session=<top-10 5min basic session> (dynamic from API). */
import { execFileSync } from 'node:child_process';
import { BASE, sleep, call, getState, getOverview, waitUi, waitImages, armCreateCapture, ensureAdminLogin, getPage, audit, readUi, readLobby, readFinish, viewShot, scrollTop } from './lib.mjs';
import { makeChecker, installVoiceProbe, voiceSnap, selectLanding, readLb, waitLbSettled, fmtMoney, compareLeaderboard } from './r4help.mjs';

const { findings, log, check, save } = makeChecker('timed-out-1440');
findings.context = { startedAt: new Date().toISOString() };
const page = await getPage(1440, 900);
const PY = 'C:\\Users\\CSH\\.dsh\\dsh-runtimes\\dsh-primary-runtime\\dependencies\\python\\python.exe';
const ROOT = 'C:/Users/CSH/Desktop/1';
const AI_TYPES = ['event_alert', 'event_bonus', 'event_fail'];
const scrollToEl = async (sel, offset = 84) => {
  await page.evaluate(({ sel, offset }) => { const e = document.querySelector(sel); if (e) window.scrollTo(0, e.getBoundingClientRect().top + window.scrollY - offset); }, { sel, offset });
  await sleep(420);
};
const shot = async (name) => { await waitImages(page, 5000); await sleep(140); await viewShot(page, name); findings.shots.push(name); log('SHOT', name); return name; };
const parseClock = (s) => { if (!s) return null; const m = String(s).trim().match(/^(\d{1,2}):(\d{2})$/); return m ? Number(m[1]) * 60 + Number(m[2]) : null; };
const overflowOf = async () => await page.evaluate(() => ({ vw: window.innerWidth, docW: document.documentElement.scrollWidth, bodyW: document.body.scrollWidth, scrollX: window.scrollX }));
const finishDom = async () => await page.evaluate(() => {
  const txt = (s) => { const e = document.querySelector(s); return e ? e.innerText.replace(/\s+/g, ' ').trim() : null; };
  return {
    grade: txt('#finishGrade'), gradeLabel: txt('#finishGradeLabel'), gradeDesc: txt('#finishGradeDesc'),
    gradeAttr: (() => { const e = document.querySelector('.finish-grade-card'); return e ? e.getAttribute('data-grade') : null; })(),
    timedBadgeCls: (() => { const e = document.querySelector('#finishTimedBadge'); return e ? e.className : null; })(),
    bodyTimedOut: document.body.dataset.timedOut || null,
    orderRows: [...document.querySelectorAll('#finishOrderList .fot-row')].map((e) => ({ cls: e.className, st: e.getAttribute('data-order-status'), expired: e.classList.contains('is-expired'), text: e.innerText.replace(/\s+/g, ' ').trim().slice(0, 170) })),
    ledgerRows: [...document.querySelectorAll('#finishLedger .ledger-row')].map((e) => ({ cls: e.className, amt: (e.querySelector('.ledger-amt') || {}).innerText || '', text: e.innerText.replace(/\s+/g, ' ').trim().slice(0, 190) })),
    lb: {
      panelHidden: (() => { const e = document.querySelector('#finishLbPanel'); return e ? e.hidden : null; })(),
      resultCls: (() => { const e = document.querySelector('#finishLbBody .flb-result'); return e ? e.className : null; })(),
      big: txt('#finishLbBody .flb-rank-big'), sub: txt('#finishLbBody .flb-result .flb-sub'),
      rows: [...document.querySelectorAll('#finishLbBody .flb-row')].map((e) => ({ cls: e.className, rank: (e.querySelector('.flb-rank') || {}).innerText || '', player: (e.querySelector('.flb-player') || {}).innerText.replace(/\s+/g, ' ').trim() || '', net: (e.querySelector('.flb-net') || {}).innerText || '', orders: (e.querySelector('.flb-orders') || {}).innerText || '', tags: (e.querySelector('.flb-tags') || {}).innerText.replace(/\s+/g, ' ').trim() || '' })),
      goLb: [...document.querySelectorAll('#finishLbBody [data-go-lb]')].length,
      topHead: txt('#finishLbBody .flb-top-head'),
      body: txt('#finishLbBody')
    }
  };
});

let sid = '', key = '', room = '';
let st = null;

async function doAction(body) {
  const actionId = 'r4to-' + Date.now() + '-' + Math.floor(Math.random() * 1e6);
  return await call(page, 'POST', `/PackSort/api/sessions/${sid}/action`, Object.assign({ key, actionId }, body));
}

try {
  /* ---------------- 0. setup: landing, select goods+5+basic, create ---------------- */
  await ensureAdminLogin(page);
  await waitUi(page, () => { const e = document.querySelector('#view-landing'); return e && !e.hidden && document.querySelectorAll('#difficultyCards .diff-card').length >= 3 && document.querySelectorAll('#timeLimitOptions [data-time-limit]').length === 3; }, undefined, 25000);
  await installVoiceProbe(page);
  const ov0 = await getOverview(page);
  findings.context.before = { activeSessionId: ov0.activeSessionId || null, activeStatus: ov0.activeSessionStatus || null, historyCount: (ov0.recentRounds || (ov0.history && ov0.history.recentRounds) || []).length, totalRounds: ov0.totalRounds };
  log('OVERVIEW-BEFORE', JSON.stringify(findings.context.before));
  await scrollTop(page);
  await selectLanding(page, { mode: 'goods', diff: 'basic', tl: 5 });
  await sleep(420);
  await armCreateCapture(page);
  await page.evaluate(() => document.querySelector('#btnStart').click());
  const capOk = await waitUi(page, () => window.__r4create && window.__r4create.length >= 1, undefined, 9000);
  const created = await page.evaluate(() => window.__r4create[window.__r4create.length - 1]);
  const payload = JSON.parse(created.body || '{}');
  const cj = created.json || {};
  sid = cj.sessionId || cj.id || (cj.state && cj.state.id) || '';
  key = cj.scannerKey || cj.key || cj.scanKey || '';
  room = cj.roomCode || (cj.state && cj.state.roomCode) || '';
  findings.context.created = { sid, payload, roomLen: (room || '').length, keyLen: (key || '').length };
  check('创建新局（UI）：payload materialMode=goods / timeLimitMinutes=5 / difficulty=basic；返回 sessionId/roomCode/scannerKey', !!capOk && payload.materialMode === 'goods' && payload.timeLimitMinutes === 5 && payload.difficulty === 'basic' && !!sid && !!key && !!room, findings.context.created);

  const inLobby = await waitUi(page, () => { const e = document.querySelector('#view-lobby'); return e && !e.hidden && document.querySelector('#lobbyOrderCount'); }, undefined, 9000);
  await sleep(500);
  const lob = await readLobby(page);
  check('Lobby：限时 5 分钟 · 目标 24 单 · 连接后才开始计时；订单目标 24', inLobby && lob.view === 'lobby' && /限时 5 分钟/.test(lob.banner || '') && /目标\s*24\s*单/.test(lob.banner || '') && /扫码端连接成功后才开始计时/.test(lob.banner || '') && lob.orderCount === '24', { banner: (lob.banner || '').slice(0, 200), orderCount: lob.orderCount });

  const jr = await call(page, 'POST', '/PackSort/api/scan/join', { roomCode: room, key });
  check('扫码端 join 成功', jr.status === 200 && jr.data && jr.data.ok !== false, { status: jr.status, ok: jr.data && jr.data.ok });
  const enteredPlaying = await waitUi(page, () => { const e = document.querySelector('#view-playing'); return e && !e.hidden && document.querySelector('#statTimer'); }, undefined, 12000);
  for (let i = 0; i < 24; i++) { st = await getState(page, sid); if (st.status === 'Playing') break; await sleep(180); }
  check('join 后进入 Playing：status=Playing、deadlineUtc 已生成、remainingSeconds≈300', enteredPlaying && st.status === 'Playing' && !!st.deadlineUtc && Number(st.remainingSeconds) > 280 && Number(st.remainingSeconds) <= 300, { enteredPlaying, status: st.status, remainingSeconds: st.remainingSeconds, deadlineUtc: st.deadlineUtc, total: st.totalOrders });
  check('state：goods / 5min / basic / totalOrders=24 / isTimed=true / timedOut=false', st.materialMode === 'goods' && Number(st.timeLimitMinutes) === 5 && Number(st.totalOrders) === 24 && st.isTimed === true && st.timedOut === false && st.difficulty === 'basic', { mode: st.materialMode, tl: st.timeLimitMinutes, total: st.totalOrders, isTimed: st.isTimed, timedOut: st.timedOut, diff: st.difficulty });

  /* ---------------- 1. complete 7 orders (goods single-action; numeric orders via numeric action) ---------------- */
  let guard = 0;
  let numOrders = 0, plainOrders = 0;
  const doneSeqs = [];
  let prevCompleted = 0;
  while (guard++ < 40) {
    st = await getState(page, sid);
    if (st.status !== 'Playing') break;
    const cur = (st.orders || []).find((x) => x.id === st.activeOrderId);
    if (!cur) { check('Playing 中存在 active 订单', false, { activeOrderId: st.activeOrderId }); break; }
    if (Number(st.completedOrders) >= 7) break;
    if (cur.stage === 'awaiting_order') {
      const raw = cur.goodsBarcode || ('PSSKU:' + cur.sku);
      const r = await doAction({ type: 'scan', rawCode: raw });
      if (!(r.status === 200 && r.data && r.data.ok === true)) { check('扫商品条码接单 #' + cur.seq + ' → 200 ok', false, { status: r.status, data: r.data && JSON.stringify(r.data).slice(0, 200) }); break; }
      await sleep(150);
      st = await getState(page, sid);
      if (cur.numericFields && cur.numericFields.length) {
        if (st.status === 'Playing' && st.activeOrderId === cur.id && st.orders.find((x) => x.id === cur.id).stage === 'awaiting_numeric') numOrders++;
        else { check('数字单 #' + cur.seq + ' 扫商品码后进入 awaiting_numeric', false, { stage: st.orders.find((x) => x.id === cur.id) && st.orders.find((x) => x.id === cur.id).stage }); break; }
      } else { plainOrders++; if (Number(st.completedOrders) > prevCompleted) { doneSeqs.push(cur.seq); prevCompleted = Number(st.completedOrders); } }
    } else if (cur.stage === 'awaiting_numeric') {
      const vals = {};
      (cur.numericFields || []).forEach((f) => { vals[f.key] = String(f.value); });
      const r = await doAction({ type: 'numeric', values: vals });
      if (!(r.status === 200 && r.data && r.data.ok === true)) { check('数字单 #' + cur.seq + ' 提交 numeric → 200 ok', false, { status: r.status, data: r.data && JSON.stringify(r.data).slice(0, 200) }); break; }
      await sleep(150);
      st = await getState(page, sid);
      if (Number(st.completedOrders) > prevCompleted) { doneSeqs.push(cur.seq); prevCompleted = Number(st.completedOrders); }
    } else { check('goods 正常流程只应出现 awaiting_order / awaiting_numeric，实际 #' + cur.seq + '=' + cur.stage, false, { stage: cur.stage }); break; }
  }
  st = await getState(page, sid);
  findings.context.first7 = { doneSeqs, numOrders, plainOrders, completed: st.completedOrders };
  check('前 7 单完成（goods 单动作；含数字单走扫码端 numeric）：completedOrders=7、numOrders+plainOrders=7', Number(st.completedOrders) === 7 && doneSeqs.length === 7 && numOrders + plainOrders === 7, findings.context.first7);

  /* ---------------- 2. order #8 active: event_alert exists (bulletin) ---------------- */
  const o8 = (st.orders || []).find((x) => x.id === st.activeOrderId);
  const alerts = (st.events || []).filter((e) => AI_TYPES.includes(e.type));
  const lastAlert = alerts.filter((e) => e.type === 'event_alert').slice(-1)[0] || null;
  findings.context.order8 = { activeSeq: o8 && o8.seq, stage: o8 && o8.stage, activeOrderId: st.activeOrderId, alertSeq: lastAlert && lastAlert.seq, alertTitle: lastAlert && lastAlert.title, alertMsg: lastAlert && lastAlert.message, activeIncident: st.activeIncident && { kind: st.activeIncident.kind, status: st.activeIncident.status, title: st.activeIncident.title }, maxSeq: Math.max(0, ...(st.events || []).map((e) => e.seq || 0)) };
  log('ORDER8', JSON.stringify(findings.context.order8));
  check('完成 7 单后 active 订单为 #8（awaiting_order），第 2 单起触发的 AI 突发事件已产生 event_alert（bulletin 临时新规）', !!o8 && Number(o8.seq) === 8 && o8.stage === 'awaiting_order' && !!lastAlert && /event_alert/.test(lastAlert.type) && Number(lastAlert.seq) > 0, findings.context.order8);
  check('activeIncident 处于进行中（与 AI 面板一致）', !!st.activeIncident && /active|进行中/i.test(String(st.activeIncident.status || '')) && /bulletin|临时新规/.test(String(st.activeIncident.kind || '') + String(st.activeIncident.title || '') + String(st.activeIncident.rule || '')), { activeIncident: st.activeIncident && { kind: st.activeIncident.kind, status: st.activeIncident.status, title: st.activeIncident.title } });
  await sleep(300);

  /* ---------------- 3. accelerate deadline to now+14s, reload ?session= ---------------- */
  const beforeReloadLog = await voiceSnap(page);
  findings.context.beforeReload = { utter: beforeReloadLog.utter.length, log: (beforeReloadLog.log || []).map((x) => x.key + ':' + x.spoken + ':' + (x.reason || '')), mode: beforeReloadLog.mode };
  log('BEFORE-RELOAD', JSON.stringify(findings.context.beforeReload));
  const pyOut = execFileSync(PY, [ROOT + '/scripts/pack-sort/e2e-r4-display/set_deadline.py', sid, '14'], { cwd: ROOT, env: Object.assign({}, process.env, { PYTHONUTF8: '1' }), encoding: 'utf8' }).trim();
  const setAtMs = Date.now();
  log('SET-DEADLINE', pyOut);
  findings.context.deadline = { setAtMs, pyOut, expectedDeadlineMs: setAtMs + 14000 };

  await page.goto(BASE + '/PackSort?session=' + sid);
  const backPlaying = await waitUi(page, () => { const e = document.querySelector('#view-playing'); return e && !e.hidden && document.querySelector('#statTimer') && /^\d{2}:\d{2}$/.test((document.querySelector('#statTimer').innerText || '').trim()); }, undefined, 9000);
  await sleep(250);
  await installVoiceProbe(page);
  const snapR = await voiceSnap(page);
  const evLogs = (snapR.log || []).filter((x) => /^ev:/.test(String(x.key || '')));
  const baseVoice = { wasReload: true, evLogs: evLogs.map((x) => x.key + ':' + x.spoken + ':' + (x.reason || '')), utter: snapR.utter.length, mode: snapR.mode, info: snapR.info };
  const uiR = await readUi(page);
  const timerR = parseClock(uiR.shift.stats[0]);
  findings.context.afterReload = { backPlaying, view: uiR.view, timer: uiR.shift.stats[0], timerLabel: uiR.shift.timerLabel, timerCls: uiR.timerCls, badge: uiR.timedBadge, badgeCls: await page.evaluate(() => { const e = document.querySelector('#shiftTimedBadge'); return e ? e.className : null; }), baseVoice, alertSeq: lastAlert && lastAlert.seq };
  log('AFTER-RELOAD', JSON.stringify(findings.context.afterReload).slice(0, 900));
  check('刷新恢复（?session= 重载，倒计时中）：直接回到 Playing，未跳 Lobby/landing；倒计时 mm:ss 已恢复且 > 0、≤ 00:14', backPlaying && uiR.view === 'playing' && timerR !== null && timerR > 0 && timerR <= 14, { backPlaying, view: uiR.view, timer: uiR.shift.stats[0], timerLabel: uiR.shift.timerLabel });
  check('重载后顶栏：限时 5 分钟徽标 + 倒计时标签「限时剩余」，且剩余 ≤30s 已进入紧迫态（is-urgent 加在 #statTimer / 计时框 / 徽标上）', /限时 5 分钟/.test(uiR.timedBadge || '') && /限时剩余|剩余/.test(uiR.shift.timerLabel || '') && /is-urgent/.test(uiR.timerCls || '') && /is-urgent/.test(findings.context.afterReload.badgeCls || ''), { timerLabel: uiR.shift.timerLabel, timerCls: uiR.timerCls, badgeCls: findings.context.afterReload.badgeCls });
  check('刷新基线：历史旧 AI 事件不重读（重载后无任何 ev: 语音日志、utter=0；此前的 event_alert #' + (lastAlert && lastAlert.seq) + ' 未重新朗读）', evLogs.length === 0 && snapR.utter.length === 0 && !(snapR.log || []).some((x) => x.key === 'ev:' + sid + ':' + (lastAlert && lastAlert.seq)), baseVoice);
  await scrollTop(page);
  await shot('timed-urgent-1440.png');

  /* ---------------- 4. watch countdown hit 00:00 → auto refresh → Finished ---------------- */
  const trace = [];
  let finishedSeen = false;
  let firstSeeFinishedAt = 0;
  const waitStart = Date.now();
  while (Date.now() - waitStart < 26000) {
    const s = await page.evaluate(() => {
      const fin = document.querySelector('#view-finished');
      const play = document.querySelector('#view-playing');
      const t = document.querySelector('#statTimer');
      const box = t ? t.parentNode : null;
      const b = document.querySelector('#shiftTimedBadge');
      return { fin: !!(fin && !fin.hidden), play: !!(play && !play.hidden), timer: t ? (t.innerText || '').trim() : null, timerUrgent: !!(t && t.classList.contains('is-urgent')), boxUrgent: !!(box && box.classList && box.classList.contains('is-urgent')), badgeUrgent: !!(b && b.classList.contains('is-urgent')) };
    });
    trace.push({ t: Date.now() - setAtMs, timer: s.timer, fin: s.fin, play: s.play, urgent: s.timerUrgent });
    if (s.fin) { finishedSeen = true; firstSeeFinishedAt = Date.now(); break; }
    await sleep(450);
  }
  findings.context.countdownTrace = trace;
  const playingTrace = trace.filter((x) => !x.fin && x.timer);
  const minTimer = Math.min(...playingTrace.map((x) => parseClock(x.timer)).filter((n) => n !== null));
  const lastPlayTimer = playingTrace.length ? playingTrace[playingTrace.length - 1].timer : null;
  const finishDelay = finishedSeen ? firstSeeFinishedAt - setAtMs : null;
  findings.context.finishTiming = { finishedSeen, finishDelayMs: finishDelay, minTimer, lastPlayTimer, samples: trace.length };
  log('TIMING', JSON.stringify(findings.context.finishTiming));
  check('倒计时归零自动刷新：计时文本递减到 ≤00:02（最后 Playing 采样 ' + lastPlayTimer + '，最小 ' + minTimer + 's），随后无需任何点击自动切换到 Finished', finishedSeen && minTimer !== null && minTimer <= 2 && playingTrace.length >= 3 && trace.some((x) => x.t > 0 && x.urgent), findings.context.finishTiming);
  check('结算时间与设定 deadline 一致：修改 DeadlineUtc 为 now+14s 后约 14s 进入 Finished（12.5s–21s 区间内）', finishDelay !== null && finishDelay >= 12500 && finishDelay <= 21000, { finishDelay, expected: 14000 });
  await waitUi(page, () => { const e = document.querySelector('#view-finished'); return e && !e.hidden; }, undefined, 3000);
  await sleep(450);

  /* ---------------- 5. Finished: state facts ---------------- */
  const stF = await getState(page, sid);
  const expired = (stF.orders || []).filter((o) => o.status === 'Expired');
  const completedO = (stF.orders || []).filter((o) => o.status === 'Completed');
  const failEvents = (stF.events || []).filter((e) => e.type === 'event_fail');
  const settledEv = (stF.events || []).filter((e) => e.type === 'settled' || e.type === 'session_settled');
  findings.context.stateAfter = { status: stF.status, timedOut: stF.timedOut, completed: stF.completedOrders, total: stF.totalOrders, expired: expired.length, completedO: completedO.length, remainingSeconds: stF.remainingSeconds, net: stF.net, earned: stF.earned, eventBonus: stF.eventBonus, deducted: stF.deducted, grade: stF.grade, accuracyPct: stF.accuracyPct, failEvents: failEvents.map((e) => ({ seq: e.seq, type: e.type, title: e.title, message: e.message, amount: e.amount })), settled: settledEv.map((e) => ({ seq: e.seq, type: e.type, title: e.title })), expiredStages: Array.from(new Set(expired.map((o) => o.stage))), failOutcomes: Array.from(new Set(failEvents.map((e) => e.outcome || ''))), maxSeq: Math.max(0, ...(stF.events || []).map((e) => e.seq || 0)) };
  log('STATE-AFTER', JSON.stringify(findings.context.stateAfter).slice(0, 1500));
  check('后端超时结算：state.status=Finished、timedOut=true、completedOrders=7、totalOrders=24、remainingSeconds=0', stF.status === 'Finished' && stF.timedOut === true && Number(stF.completedOrders) === 7 && Number(stF.totalOrders) === 24 && Number(stF.remainingSeconds) === 0, { status: stF.status, timedOut: stF.timedOut, completed: stF.completedOrders, total: stF.totalOrders, remaining: stF.remainingSeconds });
  check('订单状态：7 单 Completed + 17 单 Expired（stage=expired），无其他状态', completedO.length === 7 && expired.length === 17 && completedO.length + expired.length === 24 && expired.every((o) => o.stage === 'expired'), { completed: completedO.length, expired: expired.length, stages: findings.context.stateAfter.expiredStages });
  check('超时产生 event_fail（AI 事件未达成 · 限时结束）+ settled 结算事件', failEvents.length >= 1 && /限时结束|未达成/.test(String(failEvents[0].title || '') + String(failEvents[0].message || '')) && settledEv.length >= 1, { failEvents: findings.context.stateAfter.failEvents, settled: findings.context.stateAfter.settled });
  check('账目：net = earned + eventBonus − deducted（¥' + Number(stF.net).toFixed(2) + ' = ' + Number(stF.earned).toFixed(2) + ' + ' + Number(stF.eventBonus).toFixed(2) + ' − ' + Number(stF.deducted).toFixed(2) + '），Expired 订单无计件收入（仅 7 单贡献 earned）', Math.abs((Number(stF.earned) + Number(stF.eventBonus) - Number(stF.deducted)) - Number(stF.net)) < 0.011 && Number(stF.eventBonus) === 0 && failEvents.every((e) => !e.amount || Number(e.amount) === 0), { net: stF.net, earned: stF.earned, eventBonus: stF.eventBonus, deducted: stF.deducted });

  /* ---------------- 6. Finished DOM: copy / badge / KPIs / grade / orders / ledger ---------------- */
  const rf = await readFinish(page);
  const fd = await finishDom();
  const allText = [rf.headline, rf.sub, rf.eyebrow, rf.timedBadge, rf.badge, rf.meta, (rf.kpis || []).join(' '), (rf.money || []).join(' ')].join(' | ');
  findings.context.finishDom = { headline: rf.headline, eyebrow: rf.eyebrow, sub: rf.sub, meta: rf.meta, timedBadge: rf.timedBadge, badge: rf.badge, kpis: rf.kpis, money: rf.money, grade: { g: fd.grade, label: fd.gradeLabel, desc: fd.gradeDesc, attr: fd.gradeAttr }, buttons: rf.buttons, orderCount: fd.orderRows.length, expiredRows: fd.orderRows.filter((r) => r.expired).length, ledger: fd.ledgerRows.map((r) => ({ cls: r.cls, amt: r.amt, text: r.text.slice(0, 110) })).slice(-8) };
  log('FINISH-DOM', JSON.stringify({ headline: rf.headline, sub: rf.sub, timedBadge: rf.timedBadge, grade: findings.context.finishDom.grade, kpis: rf.kpis }).slice(0, 1000));
  check('Finished 标题/副标题：超时收工文案「时间到，本班次收工」+「限时挑战结束 · 完成 7 / 24 单，未完成订单不计件」', /时间到/.test(rf.headline || '') && /收工/.test(rf.headline || '') && /限时挑战结束/.test(rf.sub || '') && /完成\s*7\s*\/\s*24\s*单/.test(rf.sub || '') && /未完成订单不计件/.test(rf.sub || ''), { headline: rf.headline, sub: rf.sub });
  check('Finished 限时徽章：含「限时 5 分钟」且带超时收工标识；难度徽章=基础班', /限时 5 分钟/.test(rf.timedBadge || '') && /超时/.test(rf.timedBadge || '') && /基础班/.test(rf.badge || '') && rf.timedBadge != null, { timedBadge: rf.timedBadge, badge: rf.badge, timedBadgeCls: fd.timedBadgeCls });
  check('KPI 计件订单仍为 7 / 24（completed/total）；耗时 05:00；准确率/评级来自 state', /7\s*\/\s*24/.test((rf.kpis || []).join(' ')) && /计件订单/.test((rf.kpis || []).join(' ')) && /耗时/.test((rf.kpis || []).join(' ')) && /05:00/.test((rf.kpis || []).join(' ')), { kpis: rf.kpis });
  check('超时评级文案：不再出现「通关」；描述改为限时收工口径（含「限时结束」/「限时收工」）；grade 值本身仍为 state.grade（' + stF.grade + '）', fd.grade === stF.grade && !/通关/.test((fd.gradeLabel || '') + (fd.gradeDesc || '')) && /限时结束|限时收工/.test((fd.gradeLabel || '') + (fd.gradeDesc || '')), { grade: fd.grade, label: fd.gradeLabel, desc: fd.gradeDesc, attr: fd.gradeAttr, stateGrade: stF.grade });
  const expRows = fd.orderRows.filter((r) => r.expired);
  const compRows = fd.orderRows.filter((r) => !r.expired);
  const expOk = expRows.length === 17 && expRows.every((r) => /超时未完成/.test(r.text) && /不计件/.test(r.text) && /不参与净收入/.test(r.text) && /—/.test(r.text) && !/¥/.test(r.text));
  const compOk = compRows.length === 7 && compRows.every((r) => /¥/.test(r.text) && !/超时未完成/.test(r.text));
  check('订单记录：24 行；17 行 Expired 渲染为「超时未完成 · 不计件 · 不参与净收入 · 净计件 —（无 ¥）」；7 行已完成保留计件金额', expOk && compOk, { rows: fd.orderRows.length, expired: expRows.length, completed: compRows.length, expSample: expRows[0] && expRows[0].text, compSample: compRows[0] && compRows[0].text });
  const earnRows = fd.ledgerRows.filter((r) => /is-earn/.test(r.cls));
  const failRows = fd.ledgerRows.filter((r) => /is-eventfail/.test(r.cls));
  const settleRow = fd.ledgerRows.filter((r) => /is-settle/.test(r.cls));
  check('账目明细：7 条计件入账（仅已完成订单）+ event_fail 行「AI 事件未达成 · 限时结束」金额 — + 末尾「实得净收入 ¥' + Number(stF.net).toFixed(2) + '」结算行，净收入与 state.net 一致', earnRows.length === 7 && failRows.length >= 1 && failRows.every((r) => /限时结束|未达成/.test(r.text) && /—/.test(r.amt)) && settleRow.length === 1 && settleRow[0].text.includes(fmtMoney(stF.net)) && settleRow[0].text.includes('实得净收入'), { earnRows: earnRows.length, failRows: failRows.map((r) => r.text.slice(0, 90)), settle: settleRow[0] && settleRow[0].text.slice(0, 130), net: stF.net });
  check('Finished 无空图/破图（全部可见 img 已加载且 src 非空；无空 src）', rf.badImgs.length === 0, { badImgs: rf.badImgs });

  /* ---------------- 7. finish leaderboard panel (ranked or unranked, consistent with API rows.find) ---------------- */
  await waitUi(page, () => { const p = document.querySelector('#finishLbPill'); return p && !/读取中/.test(p.innerText || '') && document.querySelector('#finishLbBody .flb-result'); }, undefined, 8000);
  await sleep(280);
  const fd2 = await finishDom();
  const lbApi = (await call(page, 'GET', '/PackSort/api/leaderboard?timeLimit=5&difficulty=basic&limit=10')).data || {};
  const lbRows = lbApi.rows || [];
  const myRow = lbRows.find((r) => r.sessionId === sid) || null;
  findings.context.finishLb = { panelHidden: fd2.lb.panelHidden, pill: (await page.evaluate(() => { const p = document.querySelector('#finishLbPill'); return p ? p.innerText.trim() : null; })), resultCls: fd2.lb.resultCls, big: fd2.lb.big, sub: fd2.lb.sub, topRows: fd2.lb.rows, goLb: fd2.lb.goLb, apiTotal: lbApi.total, apiRows: lbRows.map((r) => ({ rank: r.rank, sid: r.sessionId.slice(0, 6), net: r.net, o: r.completedOrders + '/' + r.totalOrders, to: r.timedOut, me: r.isMe })), myRow: myRow && { rank: myRow.rank, net: myRow.net, completed: myRow.completedOrders, timedOut: myRow.timedOut } };
  log('FINISH-LB', JSON.stringify(findings.context.finishLb).slice(0, 1300));
  check('限时榜结果面板可见（#finishLbPanel 非 hidden），展示 5 分钟榜 · 基础班 名次 或 未上榜', fd2.lb.panelHidden === false && !!fd2.lb.big && (/(?:5 分钟榜 · 基础班 第 \d+ 名)/.test(fd2.lb.big || '') || /未上榜/.test(fd2.lb.big || '')), { panelHidden: fd2.lb.panelHidden, big: fd2.lb.big, sub: fd2.lb.sub });
  if (myRow) {
    const rankedOk = new RegExp('5 分钟榜 · 基础班 第 ' + myRow.rank + ' 名').test(fd2.lb.big || '') && /is-ranked/.test(fd2.lb.resultCls || '') && fd2.lb.sub.includes('共 ' + lbApi.total + ' 人上榜') && fd2.lb.sub.includes(fmtMoney(myRow.net)) && fd2.lb.sub.includes('完成 ' + myRow.completedOrders + '/' + myRow.totalOrders + ' 单');
    check('本局在 5 分钟榜 · 基础班 top10 内（rows.find(sessionId) 命中，第 ' + myRow.rank + ' 名）：面板显示「5 分钟榜 · 基础班 第 ' + myRow.rank + ' 名」+ 共 N 人上榜/净收入/完成单，且与 API 行一致', rankedOk, { big: fd2.lb.big, sub: fd2.lb.sub, myRow });
  } else {
    const unrankedOk = /未上榜/.test(fd2.lb.big || '') && /is-unranked/.test(fd2.lb.resultCls || '') && /前 10/.test(fd2.lb.sub || '') && /下一班再来冲榜/.test(fd2.lb.sub || '') && !/is-ranked/.test(fd2.lb.resultCls || '');
    check('本局未进 5 分钟榜 · 基础班 top 10（rows.find(sessionId) 未命中，API total=' + lbApi.total + '、第 10 名净收入 ¥' + (lbRows[9] ? Number(lbRows[9].net).toFixed(2) : '?') + ' > 本局 ¥' + Number(stF.net).toFixed(2) + '）：面板显示「未上榜」+「暂未进入 5 分钟榜 · 基础班 前 10」', unrankedOk, { big: fd2.lb.big, sub: fd2.lb.sub, resultCls: fd2.lb.resultCls, total: lbApi.total, tenth: lbRows[9] && lbRows[9].net, mine: stF.net });
  }
  const topWant = lbRows.slice(0, 3);
  const topRowsOk = fd2.lb.rows.length === topWant.length && topWant.every((r, i) => { const u = fd2.lb.rows[i]; return u && String(u.rank) === String(r.rank) && u.net === fmtMoney(r.net) && u.orders === (Number(r.completedOrders) || 0) + '/' + (Number(r.totalOrders) || 0) && u.tags.includes(r.difficultyName); });
  check('限时榜面板 Top 3 行与 API 前 3 名逐项一致（名次/玩家/净收入/完成单/难度标签），共 ' + topWant.length + ' 行；带「查看完整榜单」入口（' + fd2.lb.goLb + ' 处）', topRowsOk && fd2.lb.goLb >= 1, { topRows: fd2.lb.rows, topWant: topWant.map((r) => ({ rank: r.rank, net: r.net, orders: r.completedOrders + '/' + r.totalOrders, d: r.difficultyName, player: r.player })) });
  await scrollTop(page);
  await shot('timed-finished-1440.png');
  await scrollToEl('#finishGrade', 130);
  await shot('timed-finished-grade-1440.png');
  await scrollToEl('#finishLbPanel', 100);
  await shot('timed-finished-lb-1440.png');
  await scrollToEl('#finishOrderList', 110);
  await shot('timed-finished-orders-1440.png');
  await scrollToEl('#finishLedger', 100);
  await shot('timed-finished-ledger-1440.png');
  await overflowOf().then((o) => check('Finished 1440 无横向溢出（docW <= innerWidth + 1）', o.docW <= o.vw + 1, o));

  /* ---------------- 8. voice: event_fail (and settled) newly arrived after reload must be spoken ---------------- */
  const snapF = await voiceSnap(page);
  const failSeq = Number(failEvents[0].seq) || 0;
  const maxSeqF = Math.max(0, ...(stF.events || []).map((e) => e.seq || 0));
  findings.context.voiceAfterTimeout = { failSeq, maxSeqF, log: (snapF.log || []).map((x) => ({ key: x.key, spoken: x.spoken, deduped: x.deduped, reason: x.reason || null, text: (x.text || '').slice(0, 70) })), utter: (snapF.utter || []).map((u) => (u.text || '').slice(0, 70)), cancels: snapF.cancels, info: snapF.info, mode: snapF.mode };
  log('VOICE-FAIL', JSON.stringify(findings.context.voiceAfterTimeout).slice(0, 1000));
  const failLog = (snapF.log || []).find((x) => x.key === 'ev:' + sid + ':' + failSeq);
  const failUtter = (snapF.utter || []).map((u) => u.text || '');
  check('语音播报：超时新产生的 event_fail #' + failSeq + '「' + String(failEvents[0].title || '') + '」被 PS.voice.speakEvent 朗读（__psVoiceLog 记录 ev:' + sid + ':' + failSeq + '，spoken=true；utter 文本含事件标题/文案）', !!failLog && failLog.spoken === true && failLog.deduped === false && !failLog.reason && /限时结束|未达成/.test(failLog.text || '') && failUtter.some((t) => t.includes(failLog.text || '###') || (t.includes('限时结束') || t.includes('未达成'))), { failLog, failUtter: failUtter.map((t) => t.slice(0, 60)), mode: snapF.mode });
  check('超时阶段无旧事件重读：ev: 日志只包含重载之后新到达的事件（seq > 重载基线 ' + (findings.context.order8.maxSeq || 0) + '）', (snapF.log || []).filter((x) => /^ev:/.test(String(x.key || ''))).every((x) => Number(String(x.key).split(':').pop()) > (findings.context.order8.maxSeq || 0)), { evKeys: (snapF.log || []).filter((x) => /^ev:/.test(String(x.key || ''))).map((x) => x.key), baseline: findings.context.order8.maxSeq });

  /* ---------------- 9. Play Again keeps goods/basic/5 → Lobby; then abandon the new lobby ---------------- */
  await scrollTop(page);
  await armCreateCapture(page);
  await page.evaluate(() => document.querySelector('#btnPlayAgain').click());
  const cap2Ok = await waitUi(page, () => window.__r4create && window.__r4create.length >= 1, undefined, 9000);
  const created2 = await page.evaluate(() => window.__r4create[window.__r4create.length - 1]);
  const payload2 = JSON.parse(created2.body || '{}');
  const cj2 = created2.json || {};
  const sid2 = cj2.sessionId || cj2.id || (cj2.state && cj2.state.id) || '';
  findings.context.playAgain = { sid2, payload2 };
  await waitUi(page, () => { const e = document.querySelector('#view-lobby'); return e && !e.hidden && document.querySelector('#lobbyOrderCount'); }, undefined, 9000);
  await sleep(650);
  const lob2 = await readLobby(page);
  findings.context.playAgain.lobby = { banner: lob2.banner, orderCount: lob2.orderCount, flow: (lob2.flow || '').slice(0, 90) };
  check('「再来一班」：POST payload 保持 goods / basic / timeLimitMinutes=5（同配置）', !!cap2Ok && payload2.materialMode === 'goods' && payload2.difficulty === 'basic' && payload2.timeLimitMinutes === 5 && !!sid2 && sid2 !== sid, findings.context.playAgain);
  check('「再来一班」进入 Lobby：限时 5 分钟 · 目标 24 单 · 连接后才计时；订单目标 24 单（未连接不开始计时）', lob2.view === 'lobby' && /限时 5 分钟/.test(lob2.banner || '') && /目标\s*24\s*单/.test(lob2.banner || '') && /扫码端连接成功后才开始计时/.test(lob2.banner || '') && lob2.orderCount === '24', findings.context.playAgain.lobby);
  const ab2 = await call(page, 'POST', `/PackSort/api/sessions/${sid2}/abandon`, {});
  check('清理：放弃「再来一班」的 Lobby 测试局（abandon 200）', ab2.status === 200, { status: ab2.status, ok: ab2.data && ab2.data.ok });
  await sleep(500);

  /* ---------------- 10. landing after round: leaderboard (5/basic) vs API + history timeout badge ---------------- */
  await page.goto(BASE + '/PackSort');
  await waitUi(page, () => { const e = document.querySelector('#view-landing'); return e && !e.hidden && !!document.querySelector('#leaderboardSection') && !!document.querySelector('#historyBody'); }, undefined, 12000);
  await ensureAdminLogin(page);
  await waitUi(page, () => { const e = document.querySelector('#view-landing'); return e && !e.hidden && document.querySelectorAll('#difficultyCards .diff-card').length >= 3; }, undefined, 12000);
  await sleep(600);
  await page.evaluate(() => document.querySelector('#leaderboardFilters [data-lb-diff="basic"]').click());
  await sleep(350);
  const cmp = await compareLeaderboard(page, 5, 'basic', check, 'after-timeout · 5min/basic');
  const apiRows = cmp.rows;
  const rowMine = apiRows.find((r) => r.sessionId === sid) || null;
  if (rowMine) {
    const ur = cmp.ui.rows.find((r, i) => String(apiRows[i].sessionId) === sid) || null;
    check('回首页榜单（5 分钟榜 · 基础班）：本局超时行上榜（第 ' + rowMine.rank + ' 名，' + rowMine.completedOrders + '/' + rowMine.totalOrders + '，¥' + Number(rowMine.net).toFixed(2) + '，超时），UI 行带「超时」标签与「我」高亮', !!ur && /超时/.test(ur.tags || '') && ur.meTag === true && ur.net === fmtMoney(rowMine.net) && ur.orders === rowMine.completedOrders + '/' + rowMine.totalOrders, { row: ur, api: { rank: rowMine.rank, net: rowMine.net, to: rowMine.timedOut } });
  } else {
    const tenth = apiRows[9];
    check('回首页榜单（5 分钟榜 · 基础班）：本局 7/24 净收入 ¥' + Number(stF.net).toFixed(2) + ' 未进入前 10（第 10 名 ¥' + (tenth ? Number(tenth.net).toFixed(2) : '?') + '）→ 榜单不含本局；共 ' + cmp.total + ' 人上榜、我的名次 #' + cmp.myRank + '（全量最佳）', cmp.total > 10 && (!tenth || Number(tenth.net) > Number(stF.net)), { total: cmp.total, myRank: cmp.myRank, tenth: tenth && tenth.net, mine: stF.net });
  }
  // 超时行标签（若当前 top10 含超时行则逐行校验；若全是 24/24 提前完成则记录说明）
  const toRows = apiRows.filter((r) => r.timedOut);
  findings.context.lbTimeoutRows = toRows.map((r) => ({ rank: r.rank, sid: r.sessionId.slice(0, 6), net: r.net, o: r.completedOrders + '/' + r.totalOrders }));
  if (toRows.length) {
    const uiTo = cmp.ui.rows.filter((u) => /超时/.test(u.tags || ''));
    check('榜单超时行标签：top10 中 ' + toRows.length + ' 条 timedOut 行在 UI 上均带「超时」小标（且行数与 API timedOut 数一致：' + uiTo.length + '）', uiTo.length === toRows.length, { api: findings.context.lbTimeoutRows, ui: uiTo.map((u) => u.rank + ':' + u.tags) });
  } else {
    log('NOTE 当前 5 分钟榜 · 基础班 top10 无 timedOut 行（均为提前完成高分）；超时行标签以 API/其他筛选或历史样本为准，本次跳过该子断言');
    check('榜单超时行标签：当前 top10 无 timedOut 行（全为提前完成），无「超时」小标误标（UI 与 API 一致）', cmp.ui.rows.every((u) => !/超时/.test(u.tags || '')), findings.context.lbTimeoutRows);
  }
  await scrollToEl('#leaderboardSection', 70);
  await sleep(350);
  await shot('landing-leaderboard-after-timeout-1440.png');
  // history
  await scrollToEl('#historyBody', 130);
  await sleep(350);
  const histRows = await page.evaluate(() => [...document.querySelectorAll('#historyBody .hist-row')].map((e) => ({ cls: e.className, diff: e.getAttribute('data-diff'), mode: e.getAttribute('data-mode'), text: e.innerText.replace(/\s+/g, ' ').trim().slice(0, 220), timed: (e.querySelector('.hist-timed') || {}).innerText || '', timeout: !!e.querySelector('.hist-timeout') })));
  const ov = await getOverview(page);
  const rounds = (ov.history && ov.history.recentRounds) || ov.recentRounds || [];
  const round = rounds.find((r) => r.sessionId === sid || r.id === sid) || null;
  findings.context.history = { n: histRows.length, top3: histRows.slice(0, 3), round: round && { timeLimitMinutes: round.timeLimitMinutes, timedOut: round.timedOut, completedOrders: round.completedOrders, net: round.net, difficulty: round.difficulty, materialMode: round.materialMode }, beforeCount: findings.context.before.historyCount };
  log('HISTORY', JSON.stringify(findings.context.history).slice(0, 1100));
  check('历史战绩 DOM：最新行带「限时 5 分钟」徽章 + 「超时」小标 + 基础班 + 仅商品条码', histRows.length >= 1 && /限时 5 分钟/.test(histRows[0].timed || histRows[0].text || '') && histRows[0].timeout === true && /基础班/.test(histRows[0].text || '') && /商品条码/.test(histRows[0].text || ''), histRows.slice(0, 2));
  check('历史战绩 API（overview.recentRounds）：本局行 timeLimitMinutes=5、timedOut=true、completedOrders=7、net 与 state.net 一致（' + fmtMoney(stF.net) + '）', !!round && Number(round.timeLimitMinutes) === 5 && round.timedOut === true && Number(round.completedOrders) === 7 && (round.net == null || Math.abs(Number(round.net) - Number(stF.net)) < 0.005), findings.context.history.round);
  /* 历史条数：API recentRounds 上限 10（overview 只回最近 10 条，满 10 后总数不再 +1）；DOM 只渲染前 8 条。逐行比对「超时」小标与 API timedOut 一致。 */
  const apiTimedFlags = rounds.slice(0, histRows.length).map((r) => !!r.timedOut);
  const timeoutTagOk = histRows.length === Math.min(8, rounds.length) && histRows.every((r, i) => r.timeout === apiTimedFlags[i]);
  const isNewest = !!rounds[0] && (rounds[0].sessionId === sid || rounds[0].id === sid);
  check('历史战绩：「超时」小标逐行与 API recentRounds.timedOut 一致（' + histRows.filter((r) => r.timeout).length + '/' + histRows.length + ' 行超时），「限时 5 分钟」徽章只在限时行；本局为最新一条（rounds[0]）；DOM 显示 ' + Math.min(8, rounds.length) + ' 条 = min(8, API ' + rounds.length + ' 条)；开局前 ' + findings.context.before.historyCount + ' 条 → API 上限 10 后 ' + rounds.length + ' 条', timeoutTagOk && isNewest && rounds.length === Math.min(10, findings.context.before.historyCount + 1) && histRows.every((r) => /限时 5 分钟/.test(r.timed || '') === /限时 \d+ 分钟/.test(r.text || '')), { before: findings.context.before.historyCount, apiNow: rounds.length, domNow: histRows.length, timeouts: histRows.filter((r) => r.timeout).length, apiTimedFlags, domTimed: histRows.map((r) => r.timeout), newestSid: rounds[0] && (rounds[0].sessionId || rounds[0].id) });
  await shot('landing-history-after-timeout-1440.png');
  const ovf = await overflowOf();
  check('Landing(after timeout) 1440 无横向溢出（docW <= innerWidth + 1）', ovf.docW <= ovf.vw + 1, ovf);

  /* ---------------- 11. ranked presentation on a top-10 finished 5min basic session (dynamic from API) ---------------- */
  const cand = apiRows.find((r) => r.rank <= 10 && r.completedOrders >= 1 && r.difficulty === 'basic' && r.materialMode === 'goods');
  if (cand) {
    findings.context.rankedSample = { sid: cand.sessionId, rank: cand.rank, net: cand.net, orders: cand.completedOrders + '/' + cand.totalOrders, timedOut: cand.timedOut };
    await page.goto(BASE + '/PackSort?session=' + cand.sessionId);
    const fShown = await waitUi(page, () => { const e = document.querySelector('#view-finished'); return e && !e.hidden && !!document.querySelector('#finishLbBody .flb-result'); }, undefined, 12000);
    await waitUi(page, () => { const p = document.querySelector('#finishLbPill'); return p && !/读取中/.test(p.innerText || ''); }, undefined, 8000);
    await sleep(500);
    const fd3 = await finishDom();
    const pill3 = await page.evaluate(() => { const p = document.querySelector('#finishLbPill'); return p ? p.innerText.trim() : null; });
    findings.context.rankedSample.ui = { pill: pill3, big: fd3.lb.big, sub: fd3.lb.sub, resultCls: fd3.lb.resultCls, rows: fd3.lb.rows };
    log('RANKED-SAMPLE', JSON.stringify(findings.context.rankedSample).slice(0, 900));
    const wantBig = '5 分钟榜 · 基础班 第 ' + cand.rank + ' 名';
    check('限时榜上榜态（?session= 打开 top10 内已完成局 ' + cand.sessionId.slice(0, 8) + '…）：pill「第 ' + cand.rank + ' 名」、面板「' + wantBig + '」（is-ranked）、副文案含「共 ' + cmp.total + ' 人上榜」/净收入/完成单', fShown && pill3 === '第 ' + cand.rank + ' 名' && (fd3.lb.big || '') === wantBig && /is-ranked/.test(fd3.lb.resultCls || '') && (fd3.lb.sub || '').includes('共 ' + cmp.total + ' 人上榜') && (fd3.lb.sub || '').includes(fmtMoney(cand.net)) && (fd3.lb.sub || '').includes('完成 ' + cand.completedOrders + '/' + cand.totalOrders + ' 单'), { pill: pill3, big: fd3.lb.big, sub: fd3.lb.sub, wantBig });
    check('限时榜上榜态：Top 3 行与 API 一致，带「我」高亮行（isMe 行）', fd3.lb.rows.length === Math.min(3, apiRows.length) && fd3.lb.rows.every((u, i) => String(u.rank) === String(apiRows[i].rank) && u.net === fmtMoney(apiRows[i].net) && /is-top/.test(u.cls)) && /is-me/.test(fd3.lb.rows[0].cls || ''), { rows: fd3.lb.rows, api: apiRows.slice(0, 3).map((r) => ({ rank: r.rank, net: r.net, isMe: r.isMe })) });
    await scrollTop(page);
    await shot('timed-finished-ranked-1440.png');
    await scrollToEl('#finishLbPanel', 100);
    await shot('timed-finished-ranked-lb-1440.png');
  } else {
    log('NOTE 未找到可用于上榜态验证的 5min/basic goods 已完成局（跳过 ?session= ranked 样本检查）');
    check('限时榜上榜态样本可用（5min/basic 榜存在已完成局）', false, { rows: apiRows.length });
  }

  save({ context: findings.context });
} catch (e) {
  log('FATAL', String(e && e.stack || e).slice(0, 1200));
  check('流程未抛异常完成', false, { error: String(e && e.stack || e).slice(0, 800), sid });
  save({ context: findings.context });
  process.exit(2);
}
process.exit(findings.failed ? 1 : 0);
