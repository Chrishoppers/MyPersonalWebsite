'use strict';
/* 第三轮扫码端真实后端 E2E（5088）
 * 用法：node real-r3-e2e.js adv     # advanced + physical（使用已创建并 join 的 6UZ3KR 对局，或自动创建）
 *       node real-r3-e2e.js master  # 登录 admin 新建 master + digital 对局
 * 仅用于验收：所有预期答案从后端 state(带 scanner key) 读取 + 目录映射推算；绝不进入页面可见区域。
 */
const fs = require('fs');
const path = require('path');
const { Browser, sleep } = require('./cdp.js');

const ROOT = __dirname;
const SHOTS = path.join(ROOT, 'shots');
const BASE = 'http://127.0.0.1:5088';
const MODE = (process.argv[2] || 'adv').toLowerCase();
const RUN = MODE === 'master' ? 'master' : 'adv';
const SHOT_PREFIX = RUN === 'master' ? 'real-master' : 'real-adv';

const PACK_CODES = {
  poster: 'TUBE', tablet: 'PADDED', poster_roll: 'TUBE', coffee: 'BAG', ssd: 'PADDED',
  certificates: 'DOC', icecream: 'COOL', ring: 'GIFT', figure: 'LUX', powerstation: 'HAZ',
};
const FORCED = new Set(['PADDED', 'TUBE', 'COOL', 'HAZ', 'GIFT', 'LUX']);
const RAW_RE = /PSORD:|PSSPEC:|PSLABEL:|PSNUM:/;

const results = [];
let pass = 0, fail = 0;
function check(name, cond, detail) {
  const ok = !!cond;
  if (ok) pass++; else fail++;
  const rec = { name, ok, detail: detail === undefined ? '' : (typeof detail === 'string' ? detail : JSON.stringify(detail)) };
  results.push(rec);
  console.log((ok ? 'PASS ' : 'FAIL ') + name + (rec.detail ? '  — ' + String(rec.detail).slice(0, 320) : ''));
}
function money(n) { return (Math.round((Number(n) || 0) * 100) / 100).toFixed(2); }
function consoleErrors(p) { return (p.console || []).filter((c) => c && c.type === 'error'); }
function expectSpec(order, specs) {
  const cmp = (a, b) => a - b;
  const sorted = [...order.dimsCm].sort(cmp);
  const forcedCode = PACK_CODES[order.sku];
  if (forcedCode) { const f = specs.find((s) => s.code === forcedCode); if (f) return f.code; }
  const std = specs.filter((s) => !FORCED.has(s.code));
  for (const s of std) {
    const box = [...s.dimsCm].sort(cmp);
    if (sorted[0] + 1 <= box[0] && sorted[1] + 1 <= box[1] && sorted[2] + 1 <= box[2] && order.weightKg <= s.maxWeightKg) return s.code;
  }
  return (std.length ? std[std.length - 1] : specs[specs.length - 1]).code;
}

// ---------- 登录 / 建局 / 扫码 API ----------
async function loginAndCreate(difficulty, materialMode) {
  const cookies = [];
  const store = (res) => {
    let list = [];
    try { list = res.headers.getSetCookie ? res.headers.getSetCookie() : []; } catch (e) { list = []; }
    for (const c of list) {
      const pair = c.split(';')[0]; const i = pair.indexOf('='); if (i < 0) continue;
      const n = pair.slice(0, i).trim(), v = pair.slice(i + 1);
      const idx = cookies.findIndex((x) => x.n === n);
      if (idx >= 0) cookies[idx].v = v; else cookies.push({ n, v });
    }
  };
  const cookieHeader = () => cookies.map((c) => c.n + '=' + c.v).join('; ');
  let r = await fetch(BASE + '/Auth/Login');
  store(r); const html = await r.text();
  const m = html.match(/name="__RequestVerificationToken"[^>]*value="([^"]+)"/) || html.match(/value="([^"]+)"[^>]*name="__RequestVerificationToken"/);
  if (!m) throw new Error('登录页未找到 antiforgery token');
  const body = new URLSearchParams({ username: 'admin', password: 'admin123456', returnUrl: '/PackSort', __RequestVerificationToken: m[1] });
  r = await fetch(BASE + '/Auth/Login', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'Cookie': cookieHeader() }, body: body.toString(), redirect: 'manual' });
  store(r);
  if (r.status >= 400) throw new Error('登录失败 HTTP ' + r.status);
  r = await fetch(BASE + `/PackSort/api/sessions?difficulty=${difficulty}&materialMode=${materialMode}`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'Cookie': cookieHeader() }, body: '{}' });
  const j = await r.json();
  if (!r.ok || !j.sessionId) throw new Error('建局失败 HTTP ' + r.status + ' ' + JSON.stringify(j).slice(0, 240));
  return j;
}
async function getState(info) {
  const r = await fetch(`${BASE}/PackSort/api/sessions/${info.sessionId}/state?k=${encodeURIComponent(info.scannerKey)}`);
  const j = await r.json();
  if (!r.ok || !j || !j.status) throw new Error('state failed HTTP ' + r.status + ' ' + JSON.stringify(j).slice(0, 160));
  return j;
}
async function waitState(info, pred, timeout = 6000, label = '') {
  const start = Date.now(); let last = null;
  while (Date.now() - start < timeout) {
    try { last = await getState(info); if (pred(last)) return last; } catch (e) { /* transient */ }
    await sleep(70);
  }
  if (label) console.log('  [waitState timeout] ' + label + ' last=' + (last ? `status=${last.status} rev=${last.revision} active=${last.activeOrderId} stage=${(last.orders || []).find((o) => o.id === last.activeOrderId)?.stage}` : 'null'));
  return null;
}

// ---------- 页面快照 ----------
async function snap(page) {
  return await page.eval(`(() => {
    const g = (id) => document.getElementById(id);
    const vis = (el) => !!el && el.hidden !== true && getComputedStyle(el).display !== 'none' && el.getClientRects().length > 0;
    const txt = (el) => el ? (el.textContent || '').replace(/\\s+/g, ' ').trim() : '';
    const fb = g('feedbackBar'), inc = g('incidentCard'), ai = g('aiStrip'), et = g('eventToast');
    const modal = g('numericModal'), nc = g('numericCard'), oc = g('orderCard');
    const fields = Array.from(document.querySelectorAll('#numericFields .num-input')).map((el) => ({
      key: el.dataset.key || '', value: el.value, maxLength: el.maxLength, active: !!el.closest('.num-field') && el.closest('.num-field').classList.contains('is-active'),
      readonly: el.readOnly, inputmode: el.getAttribute('inputmode'), focused: document.activeElement === el,
    }));
    const lchips = Array.from(document.querySelectorAll('#orderCard .lchip')).map((el) => ({ text: txt(el), extra: el.classList.contains('is-extra'), done: el.classList.contains('is-done') }));
    const fin = g('viewFinish');
    const finInc = Array.from(document.querySelectorAll('#finishIncidents .finish-incident')).map((el) => ({ cls: el.className, status: el.dataset.status || '', text: txt(el) }));
    const incEls = Array.from(document.querySelectorAll('#incidentHistoryList .incident-log-item')).map((el) => ({ cls: el.className, status: el.dataset.status || '', text: txt(el) }));
    const pf = window.__packflow || { sounds: [], events: [], fbs: [], toasts: [], completes: [] };
    const rawText = (document.body.innerText || '');
    const html = document.documentElement.outerHTML || '';
    const rawRe = /PSORD:|PSSPEC:|PSLABEL:|PSNUM:/;
    return {
      view: document.body.dataset.view || '', ready: document.readyState,
      fb: { open: vis(fb), tone: fb ? fb.dataset.tone : '', title: txt(g('fbTitle')), amount: vis(g('fbAmount')) ? txt(g('fbAmount')) : '', msg: txt(g('fbMsg')) },
      modal: { open: vis(modal), card: vis(nc), reopen: vis(g('numericReopen')), error: nc ? nc.classList.contains('is-error') : false,
        status: txt(g('numericStatus')), statusCls: g('numericStatus') ? g('numericStatus').className : '',
        penaltyVisible: vis(g('numericPenalty')), penaltyAmount: txt(g('numericPenaltyAmount')),
        title: txt(g('numericTitle')), orderNo: txt(g('numericOrderNo')), orderName: txt(g('numericOrderName')),
        fields, confirmAria: g('numericConfirm') ? g('numericConfirm').getAttribute('aria-disabled') : '',
        scrollable: modal ? (modal.scrollHeight > modal.clientHeight + 2) : false },
      order: { no: oc ? (oc.querySelector('.order-no span, .order-no b, .order-no') ? txt(oc.querySelector('.order-no span') || oc.querySelector('.order-no')).replace(/^订单号\\s*·?\\s*/, '') : '') : '',
        text: txt(oc), hasRec: !!oc && !!oc.querySelector('.spec-block:not(.is-manual)'), hasManual: !!oc && !!oc.querySelector('.spec-block.is-manual'),
        manualText: oc && oc.querySelector('.spec-block.is-manual') ? txt(oc.querySelector('.spec-block.is-manual')) : '',
        lchips, extraNote: oc && oc.querySelector('.label-extra-note') ? txt(oc.querySelector('.label-extra-note')) : '',
        physicalBadge: oc && oc.querySelector('.order-physical') ? txt(oc.querySelector('.order-physical')) : '' },
      stage: { stage: g('stagePanel') ? g('stagePanel').dataset.stage : '', title: txt(g('stageTitle')), desc: txt(g('stageDesc')), tag: txt(g('stageTag')), count: txt(g('stageCount')) },
      hud: { diff: txt(g('hudDiffText')), diffHidden: !vis(g('hudDiff')), completed: txt(g('hudCompleted')), total: txt(g('hudTotal')), net: txt(g('hudNet')), deduct: txt(g('hudDeduct')), time: txt(g('hudTime')), netTitle: g('hudNet') ? g('hudNet').title : '' },
      ai: { open: vis(ai), mode: txt(g('aiMode')), clean: txt(g('aiCleanText')), events: txt(g('aiEventsText')), intensity: txt(g('aiIntensity')), next: txt(g('aiNext')), fill: g('aiMeterFill') ? g('aiMeterFill').style.width : '' },
      manual: { placeholder: g('manualInput') ? g('manualInput').placeholder : '', hint: txt(g('manualHintText')), chip: vis(g('manualModeChip')), chipText: txt(g('manualModeChip')) },
      incident: { open: vis(inc), tone: inc ? inc.dataset.tone : '', type: inc ? inc.dataset.type : '', title: txt(g('incidentTitle')), kind: txt(g('incidentKind')), msg: txt(g('incidentMsg')), bonus: txt(g('incidentBonus')),
        order: txt(g('incidentOrderText')), extraOpen: vis(g('incidentExtra')), extra: txt(g('incidentExtraName')), auditOpen: vis(g('incidentAudit')), intenseOpen: vis(g('incidentIntense')), intense: txt(g('incidentIntenseText')),
        timerOpen: vis(g('incidentTimerRow')), timer: txt(g('incidentTimer')), timerHint: txt(g('incidentTimerHint')), timerFill: g('incidentTimerFill') ? g('incidentTimerFill').style.width : '',
        urgent: inc ? inc.classList.contains('is-urgent') : false, over: inc ? inc.classList.contains('is-over') : false },
      toast: { open: vis(et), tone: et ? et.dataset.tone : '', kicker: txt(g('eventToastKicker')), title: txt(g('eventToastTitle')), msg: txt(g('eventToastMsg')), amount: vis(g('eventToastAmount')) ? txt(g('eventToastAmount')) : '' },
      overlay: { completeOpen: vis(g('completeOverlay')), completeAmount: txt(g('completeAmount')), completeName: txt(g('completeName')) },
      history: { open: vis(g('incidentHistory')), count: txt(g('incidentHistoryCount')), items: incEls },
      legend: { specCount: txt(g('legendSpecCount')), labelCount: txt(g('legendLabelCount')), specText: txt(g('legendSpecs')), labelText: txt(g('legendLabels')) },
      finish: { open: vis(fin), grade: txt(g('finishGrade')), badge: txt(g('finishBadgeText')), title: txt(g('finishTitle')), sub: txt(g('finishSub')), stars: g('finishStars') ? g('finishStars').getAttribute('aria-label') : '',
        net: txt(g('finishNet')), earned: txt(g('finishEarned')), bonus: txt(g('finishEventBonus')), bonusZero: g('finishEventBonus') ? g('finishEventBonus').classList.contains('is-zero') : false, deducted: txt(g('finishDeducted')),
        orders: txt(g('finishOrders')), accuracy: txt(g('finishAccuracy')), penalties: txt(g('finishPenalties')), time: txt(g('finishTime')),
        eventsOpen: vis(g('finishEvents')), eventsSummary: txt(g('finishEventSummary')), incidents: finInc, starsHtml: g('finishStars') ? g('finishStars').innerHTML : '' },
      cam: { jobVf: g('jobViewfinder') ? g('jobViewfinder').dataset.state : '', connVf: g('connectViewfinder') ? g('connectViewfinder').dataset.state : '' },
      bodyOverflowX: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      raw: { text: rawRe.test(rawText), html: rawRe.test(html) },
      pf: { sounds: pf.sounds.map((x) => x.name), events: pf.events.map((x) => x.type + ':' + x.outcome), toasts: pf.toasts.map((x) => ({ tone: x.tone, title: x.title, amount: x.amountText || '' })), fbs: pf.fbs.map((x) => ({ tone: x.tone, title: x.title, amount: x.amount || '' })), completes: pf.completes.map((x) => ({ amount: x.amount || '', name: x.name || '' })) },
      played: (window.__played || []).slice(), vibrations: (window.__vibrations || []).length,
      miniConfetti: document.querySelectorAll('#miniConfetti .confetti-piece').length,
      finishConfetti: document.querySelectorAll('#finishConfetti .confetti-piece').length,
    };
  })()`);
}
async function shot(page, name, opts = {}) {
  try {
    if (opts.scrollTo) { await page.eval(`(() => { const el = document.getElementById(${JSON.stringify(opts.scrollTo)}); if (el) el.scrollIntoView({ block: 'center' }); return true; })()`); await sleep(260); }
    const f = await page.screenshot(SHOT_PREFIX + '-' + name + '-390.png');
    return f;
  } catch (e) { return null; }
}

// ---------- 输入动作 ----------
async function waitIdle(page, ms = 4000) {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) {
    try {
      const idle = await page.eval(`(() => { const b = document.getElementById('manualSend'); return !b || !b.disabled; })()`);
      if (idle) return true;
    } catch (e) { /* page may be navigating */ }
    await sleep(45);
  }
  return false;
}
async function waitUi(page, pred, ms = 2600, label = '') {
  const t0 = Date.now(); let last = null;
  while (Date.now() - t0 < ms) {
    try { last = await snap(page); if (pred(last)) return last; } catch (e) { /* transient */ }
    await sleep(70);
  }
  if (label) console.log(`  [waitUi timeout] ${label} view=${last && last.view} stage=${last && last.stage.stage} modal=${last && last.modal.open} fb=${last && last.fb.open}`);
  return last || await snap(page);
}
async function inputManual(page, text) {
  await waitIdle(page);
  await page.eval(`(() => { const el = document.getElementById('manualInput'); if (!el) throw new Error('no manualInput'); el.focus(); el.value = ''; el.dispatchEvent(new Event('input', { bubbles: true })); return true; })()`);
  await page.insertText(String(text));
  await sleep(40);
  await page.pressKey('Enter');
  await sleep(70);
}
async function pressKeypad(page, k) {
  await page.eval(`(() => { const b = document.querySelector('#keypad .key[data-key="${String(k)}"]'); if (!b) throw new Error('no keypad key ${String(k)}'); b.click(); return true; })()`);
  await sleep(28);
}
async function typeDigits(page, str) { for (const c of String(str)) await pressKeypad(page, c); }
async function clickEl(page, id) {
  await page.eval(`(() => { const el = document.getElementById(${JSON.stringify(id)}); if (!el) throw new Error('no el ' + ${JSON.stringify(id)}); el.click(); return true; })()`);
  await sleep(70);
}
async function waitView(page, view, timeout = 9000) {
  try { await page.waitFor(`document.body.dataset.view === ${JSON.stringify(view)}`, timeout, 'view ' + view); return true; } catch (e) { return false; }
}

// ---------- 主流程 ----------
const meta = { marks: {} };
async function runAdv(page, info) {
  // 已由 API join；页面直接打开 scanUrl 自动 join（幂等）
  await page.goto(info.scanUrl, 1400);
  check('R1 自动加入并进入作业视图', await waitView(page, 'job', 9000), 'view=' + (await snap(page)).view);
  await sleep(1200);
  let st = await getState(info);
  let s = await snap(page);
  meta.baseState = st;
  check('R2 真实 WebSocket hub 已连接', page.wsUrls.some((u) => /packSortHub/i.test(u)) && page.responses.some((r) => /packSortHub\/negotiate/i.test(r.url) && r.status === 200) && page.wsFrames > 0, { wsUrls: page.wsUrls, frames: page.wsFrames });
  check('R3 难度徽标与当前难度一致', s.hud.diff === (RUN === 'adv' ? '进阶班' : '大师班') && !s.hud.diffHidden, s.hud.diff);
  check('R4 真实 AI 调度条数据与 state 一致', s.ai.open && s.ai.mode === st.aiMode && s.ai.intensity === '×' + Number(st.aiIntensity).toFixed(2) && s.ai.clean === '连胜 ' + st.cleanStreak && s.ai.events === `事件 0 / ${st.plannedIncidentCount}` && s.ai.next === `下一事件 · 第 ${String(st.nextEventOrderSeq).padStart(2, '0')} 单`, s.ai);
  check('R5 图例动态：规格/标签数量取自 state，含新箱型/新标签', s.legend.specCount === `${st.specs.length} 种规格` && s.legend.labelCount === `${st.allLabels.length} 类标签` && /冷链保温箱/.test(s.legend.specText) && /巨无霸托盘箱/.test(s.legend.specText) && /冷藏保鲜/.test(s.legend.labelText), { sc: s.legend.specCount, lc: s.legend.labelCount, wantSc: st.specs.length, wantLc: st.allLabels.length });
  check('R6 隐藏推荐：订单卡显示「自主判箱」且无推荐规格/答案', s.order.hasManual && !s.order.hasRec && /自主判箱/.test(s.order.manualText) && /根据物品尺寸与重量，扫描正确的规格条码/.test(s.order.manualText) && !/迷你号|气泡信封|文件封|软包/.test(s.order.text), s.order.manualText.slice(0, 90));
  if (RUN === 'adv') {
    check('R7 physical：手动兜底为实物模式（占位/提示/徽标/阶段）', s.manual.placeholder === '输入条码 / 订单号' && /实物物料模式/.test(s.manual.hint) && s.manual.chip && /纸质订单/.test(s.manual.chipText) && /纸质订单/.test(s.stage.title) && s.order.physicalBadge !== '', { ph: s.manual.placeholder, title: s.stage.title, badge: s.order.physicalBadge });
  } else {
    check('R7 master digital：占位/提示为常规，无实物模式徽标与纸质提示', s.manual.placeholder === '输入条码 / 备用' && /外接扫码枪/.test(s.manual.hint) && !s.manual.chip && !/纸质订单/.test(s.stage.title) && s.order.physicalBadge === '', { ph: s.manual.placeholder, title: s.stage.title, chip: s.manual.chip, badge: s.order.physicalBadge });
  }
  check('R8 无 raw / 无横向溢出 / 无 JS 异常（初始）', !s.raw.text && s.bodyOverflowX <= 1 && page.exceptions.length === 0 && consoleErrors(page).length === 0, { raw: s.raw, ox: s.bodyOverflowX, ex: page.exceptions.length, ce: consoleErrors(page).slice(0, 3) });
  await shot(page, '01-order1-physical-hidden-rec');

  const order1 = st.orders.find((o) => o.id === st.activeOrderId);
  const EXPECT = {};
  for (const o of st.orders) EXPECT[o.seq] = expectSpec(o, st.specs);
  meta.expect = EXPECT;
  meta.initialOrder = order1;

  // 记录当前订单期望规格（测试用映射，不进入页面）
  async function scanOk(raw, orderId, expectStage, timeout = 6000) {
    const before = await getState(info);
    await inputManual(page, raw);
    let r = await waitState(info, (x) => x.revision > before.revision, 1200);
    if (!r) { // fallback: 表单直接提交
      await page.eval(`(() => { const f = document.getElementById('manualForm'); if (f && f.requestSubmit) f.requestSubmit(); return true; })()`);
      r = await waitState(info, (x) => x.revision > before.revision, timeout);
    } else {
      await sleep(110);
    }
    if (!r) return null;
    const prevOrderStage = before.orders.find((o) => o.id === orderId)?.stage;
    if (expectStage) {
      const r2 = await waitState(info, (x) => {
        const o = x.orders.find((z) => z.id === orderId);
        return x.activeOrderId !== orderId || (o && o.stage === expectStage && o.stage !== prevOrderStage);
      }, 1500);
      if (r2) r = r2;
    }
    await sleep(150);
    await waitIdle(page);
    return r;
  }
  const seen = { seq: Math.max(0, ...st.events.map((e) => e.seq)) };
  const eventLog = [];
  function absorbEvents(state) {
    const fresh = state.events.filter((e) => e.seq > seen.seq).sort((a, b) => a.seq - b.seq);
    for (const e of fresh) { seen.seq = e.seq; eventLog.push(e); }
    return fresh;
  }
  const orderDurations = {};

  async function inspectAfterCompletion(state, seq) {
    const fresh = absorbEvents(state);
    const types = fresh.map((e) => e.type);
    const first = fresh[0];
    const completed = fresh.find((e) => e.type === 'order_completed');
    const bonus = fresh.find((e) => e.type === 'event_bonus');
    const fail = fresh.find((e) => e.type === 'event_fail');
    const alert = fresh.find((e) => e.type === 'event_alert');
    return { fresh, types, first, completed, bonus, fail, alert };
  }

  // ---------- 订单 1：physical 订单号兜底 + 九宫格（关闭/重开、PSNUM、错误扣款、纠正） ----------
  await inputManual(page, order1.orderNo); // 物理模式：只输入订单号（不带 PSORD: 前缀）
  await waitState(info, (x) => x.revision > st.revision, 3000, 'order1 orderNo submit');
  st = await getState(info);
  absorbEvents(st);
  s = await waitUi(page, (x) => x.stage.stage === 'awaiting_spec' && x.fb.open, 2600, 'ui awaiting_spec');
  check('R9 physical 手动兜底：输入订单号（PS-XXXX-01）即通过订单确认', st.orders[0].stage === 'awaiting_spec' && s.fb.open && s.fb.tone === 'success' && /订单条码已(确认|识别)/.test(s.fb.title) && /已进入包装工位/.test(s.fb.msg) && !RAW_RE.test(s.fb.msg + s.fb.title), { stage: st.orders[0].stage, title: s.fb.title, msg: s.fb.msg });
  check('R10 自主判箱阶段：无推荐答案，提示按尺寸重量选择', s.stage.stage === 'awaiting_spec' && /自主判箱/.test(s.stage.title) && /自主判断|自主判箱/.test(s.stage.desc) && !/迷你号|气泡信封/.test(s.stage.desc + s.stage.title), { title: s.stage.title, desc: s.stage.desc.slice(0, 70) });

  // 先扫描错误规格？不：先走正确规格，数字阶段再测错扣。规格答案由目录推算
  const spec1 = EXPECT[order1.seq];
  st = await scanOk('PSSPEC:' + spec1, order1.id, 'awaiting_labels');
  check('R11 新箱型扫码通过（规格码由尺寸/重量/PackCode 推算，服务端接受）', !!st && st.orders[0].stage === 'awaiting_labels' && st.orders[0].acceptedLabels.length === 0, st ? { stage: st.orders[0].stage, expect: spec1 } : 'timeout');
  if (!st) st = await getState(info);
  s = await waitUi(page, (x) => x.stage.stage === 'awaiting_labels', 2600, 'ui awaiting_labels');
  check('R12 新标签 + 加贴/普通标签进度显示正常', s.stage.stage === 'awaiting_labels' && /标签/.test(s.stage.title) && s.order.lchips.length === order1.labels.length && s.order.lchips.every((c) => !c.done), s.order.lchips.map((c) => c.text));

  // 扫全部标签（真实 labelDefs.rawCode）
  for (const id of order1.labels) {
    const def = (st.orders[0].labelDefs || []).find((d) => d.id === id) || (st.allLabels || []).find((d) => d.id === id);
    const raw = (def && def.rawCode) || ('PSLABEL:' + id);
    const before = st.revision;
    await inputManual(page, raw);
    st = await waitState(info, (x) => x.revision > before, 3000, 'label ' + id);
    if (!st) throw new Error('label scan timeout ' + id);
    absorbEvents(st);
    await sleep(100);
  }
  st = await getState(info);
  const nf1 = st.orders[0].numericFields || [];
  const wantFields = RUN === 'adv' ? 3 : 4;
  check(`R13 数字阶段自动弹出九宫格（真实 ${RUN === 'adv' ? 'advanced' : 'master'} ${nf1.length} 字段）`, st.orders[0].stage === 'awaiting_numeric' && nf1.length === wantFields, { stage: st.orders[0].stage, keys: nf1.map((f) => f.key + '/' + f.maxLength) });
  await sleep(350);
  s = await waitUi(page, (x) => x.modal.open && x.modal.fields.length === nf1.length, 2600, 'ui modal ' + nf1.length + ' fields');
  if (!s) s = await snap(page);
  check(`R14 弹层内容：${nf1.length} 个字段按数组顺序、maxLength 取自数据、只读+无系统键盘`, s.modal.open && s.modal.card && s.modal.fields.length === nf1.length && s.modal.fields.map((f) => f.key).join(',') === nf1.map((f) => f.key).join(',') && s.modal.fields.every((f, i) => f.value === '' && f.readonly && f.inputmode === 'none' && f.maxLength === nf1[i].maxLength) && /包装数量/.test(s.order.text), { fields: s.modal.fields, nf: nf1.map((f) => f.key + '/' + f.maxLength) });
  check('R15 弹层显示订单号+物品名+全部字段标签且不泄露答案', s.modal.orderNo === order1.orderNo && s.modal.orderName === order1.name && nf1.every((f) => s.order.text.includes(f.label)) && !RAW_RE.test(s.modal.orderNo + s.modal.orderName), { no: s.modal.orderNo, name: s.modal.orderName, labels: nf1.map((f) => f.label), missing: nf1.filter((f) => !s.order.text.includes(f.label)).map((f) => f.label) });
  check('R16 未填完不可确认（aria-disabled=true）', s.modal.confirmAria === 'true' && /未填写/.test(s.modal.status), { aria: s.modal.confirmAria, status: s.modal.status });
  check('R17 无横向溢出（弹层打开，390 宽）', s.bodyOverflowX <= 1, { ox: s.bodyOverflowX, scrollable: s.modal.scrollable });
  await shot(page, '02-numeric-modal-3field');

  // 关闭弹层 → 保留重开入口
  await clickEl(page, 'numericClose');
  await sleep(180);
  s = await snap(page);
  check('R18 关闭弹层：弹层隐藏、重开入口出现、阶段仍为数字确认', !s.modal.open && !s.modal.card && s.modal.reopen && s.stage.stage === 'awaiting_numeric', { open: s.modal.open, reopen: s.modal.reopen });
  await shot(page, '03-modal-closed-reopen');

  // PSNUM 本地填格：扫描第 1 个字段的首位数字（不发送 action，不增 revision）
  const revBeforePsnum = st.revision;
  await inputManual(page, 'PSNUM:' + String(nf1[0].value)[0]);
  await sleep(450);
  st = await getState(info);
  s = await snap(page);
  check('R19 PSNUM 数字卡本地填写：不发请求、不扣款、自动重开弹层并填入当前格', st.revision === revBeforePsnum && s.modal.open && s.modal.fields[0].value === String(nf1[0].value)[0] && s.hud.deduct === '¥0.00', { rev: st.revision, v0: s.modal.fields[0].value, expectedFirst: String(nf1[0].value)[0] });
  await shot(page, '04-psnum-local-filled');

  // 清空 → 填错误 qty（9）→ 其余正确 → 确认 → 期望 error + 实扣
  await clickEl(page, 'keypad'); // no-op guard (id may not exist as button)
  await pressKeypad(page, 'clear');
  const wrongQty = String(nf1[0].value) === '9' ? '8' : '9';
  await typeDigits(page, wrongQty);
  for (let i = 1; i < nf1.length; i++) await typeDigits(page, String(nf1[i].value));
  await sleep(120);
  s = await snap(page);
  check('R20 九宫格自动跳格：3 字段依次填满（错误值仅第一格）', s.modal.fields[0].value === wrongQty && s.modal.fields.slice(1).every((f, i) => f.value === String(nf1[i + 1].value)) && s.modal.confirmAria === 'false', s.modal.fields.map((f) => f.value));
  const revBeforeWrong = st.revision;
  await clickEl(page, 'numericConfirm');
  const stWrong = await waitState(info, (x) => x.revision > revBeforeWrong, 5000, 'wrong numeric');
  if (!stWrong) throw new Error('wrong numeric no state change');
  st = stWrong;
  s = await waitUi(page, (x) => x.modal.open && x.modal.error && x.modal.penaltyVisible, 3200, 'ui numeric error');
  if (!s) s = await snap(page);
  const wrongBase = Number((st.settings && st.settings.penaltyWrongQty != null) ? st.settings.penaltyWrongQty : 1.0);
  const wrongMult = Number((st.difficultyInfo && st.difficultyInfo.penaltyMultiplier) || 1);
  const wrongPenalty = Math.round(wrongBase * wrongMult * 100) / 100;
  const evWrong = st.events.filter((e) => e.seq > seen.seq).sort((a, b) => a.seq - b.seq);
  for (const e of evWrong) seen.seq = Math.max(seen.seq, e.seq);
  eventLog.push(...evWrong);
  const dedEv = evWrong.find((e) => e.type === 'deducted');
  const actualDeduct = dedEv ? Math.abs(Number(dedEv.amount)) : NaN;
  check(`R21 数字确认错误：真实扣款（基础 ${money(wrongBase)} × ${RUN === 'adv' ? '进阶' : '大师'} ${wrongMult} = ¥${money(wrongPenalty)}）且 outcome=error`, st.orders[0].stage === 'awaiting_numeric' && evWrong.some((e) => e.type === 'deducted' && e.outcome === 'error') && Math.abs(actualDeduct - wrongPenalty) < 0.001 && Math.abs(Number(st.deducted) - wrongPenalty) < 0.001 && Number(st.deducted) === Math.abs(Number(st.orders[0].penaltyAmount)) + 0, { deducted: st.deducted, actualDeduct, events: evWrong.map((e) => e.type + ':' + e.amount) });
  check(`R22 错误反馈：弹层保持打开、标红、内联脱敏消息、保留已填内容、扣款条 −¥${money(wrongPenalty)}`, s.modal.open && s.modal.error && s.modal.penaltyVisible && s.modal.penaltyAmount === '−¥' + money(wrongPenalty) && s.modal.fields[0].value === wrongQty && s.fb.open && s.fb.tone === 'error' && /扣款/.test(s.fb.title) && s.fb.amount === '−¥' + money(wrongPenalty) && s.modal.status.length > 4 && !/应为|PSNUM|PSORD|PSSPEC|PSLABEL/.test(s.modal.status + s.fb.msg + s.fb.title), { status: s.modal.status, fbTitle: s.fb.title, fbMsg: s.fb.msg, penalty: s.modal.penaltyAmount, fbAmount: s.fb.amount });
  check('R23 错误扣款音效/反馈正常，未误播成功音', s.played.includes('deduction.wav') && s.played[s.played.length - 1] === 'deduction.wav', s.played.slice(-6));
  await shot(page, '05-numeric-error-real');

  // 清空，重新填正确 → 成功
  await pressKeypad(page, 'clear');
  await typeDigits(page, String(nf1[0].value));
  for (let i = 1; i < nf1.length; i++) await typeDigits(page, String(nf1[i].value));
  await sleep(120);
  s = await snap(page);
  check('R24 清空后可重填；全部填满才可确认（错误已清除）', s.modal.fields.map((f) => f.value).join('|') === nf1.map((f) => String(f.value)).join('|') && s.modal.confirmAria === 'false' && !s.modal.error && !s.modal.penaltyVisible, { vals: s.modal.fields.map((f) => f.value), aria: s.modal.confirmAria, err: s.modal.error });
  await shot(page, '06-numeric-filled-correct');
  const revBeforeNumOk = st.revision;
  await clickEl(page, 'numericConfirm');
  st = await waitState(info, (x) => x.revision > revBeforeNumOk && x.activeOrderId !== order1.id, 6000, 'order1 complete');
  if (!st) throw new Error('order1 numeric success no advance');
  await sleep(380);
  s = await snap(page);
  const ev1 = await inspectAfterCompletion(st, order1.seq);
  const nextInc = st.activeIncident;
  const sumDone1 = st.orders.filter((o) => o.status === 'Completed').reduce((a, o) => a + Number(o.pieceAmount || 0), 0);
  const nextIncSeq = nextInc ? (nextInc.orderSeq ?? (st.orders.find((o) => o.id === nextInc.orderId) || {}).seq ?? nextInc.seq) : null;
  check('R25 订单 1 完成：+¥ 计件、进入订单 2、结算事件提示（bulletin）已下发', st.completedOrders === 1 && Math.abs(st.earned - sumDone1) < 0.01 && sumDone1 > 0 && ev1.types.includes('order_completed') && ev1.types.includes('event_alert') && nextInc && nextInc.type === 'bulletin' && nextIncSeq === 2, { types: ev1.types, earned: st.earned, sumDone1, piece: order1.pieceAmount, inc: nextInc && { type: nextInc.type, seq: nextIncSeq, orderId: nextInc.orderId, extra: nextInc.extraLabelName, bonus: nextInc.bonus } });
  check('R26 事件提示 toast（warn）+ 活动事件卡（bulletin，加贴要求）出现', s.toast.open && s.toast.tone === 'warn' && /事件提示/.test(s.toast.kicker) && s.incident.open && s.incident.type === 'bulletin' && s.incident.tone === 'amber' && s.incident.extraOpen && s.incident.extra === nextInc.extraLabelName && s.incident.bonus === '+¥' + money(nextInc.bonus) && /临时新规/.test(s.incident.title), { toast: s.toast, inc: { type: s.incident.type, title: s.incident.title, extra: s.incident.extra, bonus: s.incident.bonus } });
  check('R27 event_alert 音效（event_alert.wav）已播放且不与成功音冲突', s.pf.sounds.includes('event_alert') || s.played.some((p) => /event_alert/.test(p)), { sounds: s.pf.sounds.slice(-6), played: s.played.slice(-6) });
  await shot(page, '07-bulletin-incident-alert-toast');

  // ---------- 订单 2（bulletin 加贴） ----------
  async function freshActive() {
    const x = await getState(info);
    const o = x.orders.find((z) => z.id === x.activeOrderId);
    return { x, o };
  }
  async function scanExpected(stage, raw, expectStage) {
    const { x, o } = await freshActive();
    const before = x.revision;
    await inputManual(page, raw);
    let r = await waitState(info, (z) => z.revision > before, 6000, 'scan ' + stage);
    if (!r) throw new Error('scan timeout ' + stage + ' raw=' + raw);
    absorbEvents(r);
    if (expectStage) {
      const ok = await waitState(info, (z) => { const q = z.orders.find((u) => u.id === o.id); return z.activeOrderId !== o.id || (q && q.stage === expectStage); }, 2500, 'stage ' + expectStage);
      if (ok) r = ok;
    }
    await sleep(140);
    await waitIdle(page);
    return r;
  }
  async function completeCurrentOrder(seq, opts = {}) {
    const t0 = Date.now();
    let cur = await getState(info);
    let order = cur.orders.find((o) => o.id === cur.activeOrderId);
    if (!order || order.seq !== seq) throw new Error(`expected active seq ${seq}, got ${order && order.seq}`);
    // 订单条码
    if (order.stage === 'awaiting_order') {
      await scanExpected('order', order.barcode || ('PSORD:' + order.orderNo), 'awaiting_spec');
    }
    // 规格
    cur = await getState(info); order = cur.orders.find((o) => o.id === cur.activeOrderId);
    if (order && order.stage === 'awaiting_spec') {
      const exp = EXPECT[seq];
      if (opts.wrongSpec) {
        const wrong = exp === 'XS' ? 'S' : 'XS';
        const before = cur.revision;
        await inputManual(page, 'PSSPEC:' + wrong);
        const rw = await waitState(info, (z) => z.revision > before, 5000, 'wrong spec');
        if (!rw) throw new Error('wrong spec no change');
        absorbEvents(rw);
        await sleep(520);
        let sw = await snap(page);
        if (!(sw.toast.open && sw.toast.tone === 'fail')) {
          const tw0 = Date.now();
          while (Date.now() - tw0 < 5600) { await sleep(160); sw = await snap(page); if (sw.toast.open && sw.toast.tone === 'fail') break; }
        }
        const evw = rw.events.filter((e) => e.seq > seen.seq); // 已 absorb；改用本次比较
        const recent = rw.events.slice(-2);
        check('R-AUDIT1 巡检期间错扫规格：deducted + event_fail 同时产生，实扣 ¥2.50', recent.some((e) => e.type === 'deducted' && e.outcome === 'error') && recent.some((e) => e.type === 'event_fail' && e.outcome === 'error') && Math.abs(Math.abs(Number((recent.find((e) => e.type === 'deducted') || {}).amount || 0)) - 2.5) < 0.001, recent.map((e) => e.type + ':' + e.outcome + ':' + e.amount));
        check('R-AUDIT2 错扫时：红扣款反馈 + 柔和事件失败 toast 并存且不重叠；不误播 scan_error；事件卡隐藏', sw.fb.open && sw.fb.tone === 'error' && /扣款/.test(sw.fb.title) && sw.toast.open && sw.toast.tone === 'fail' && !sw.incident.open && sw.pf.sounds.includes('event_fail') && !sw.pf.sounds.includes('scan_error') && !RAW_RE.test(sw.fb.msg + sw.toast.msg + sw.toast.title), { fb: sw.fb.title + ' / ' + sw.fb.msg, toast: sw.toast.tone + ' / ' + sw.toast.title + ' / ' + sw.toast.msg.slice(0, 40), sounds: sw.pf.sounds.slice(-8) });
        await shot(page, '09-audit-failed-deduct-and-event-fail');
        cur = await getState(info);
      }
      await scanExpected('spec', 'PSSPEC:' + exp, 'awaiting_labels');
      cur = await getState(info); order = cur.orders.find((o) => o.id === cur.activeOrderId);
    }
    // 标签（每次重新取最新 pending；加贴标签自动包含在 order.labels）
    let guard = 0;
    while (guard++ < 10) {
      cur = await getState(info); order = cur.orders.find((o) => o.id === cur.activeOrderId);
      if (!order || order.stage !== 'awaiting_labels') break;
      const pending = order.labels.filter((id) => !(order.acceptedLabels || []).includes(id));
      if (!pending.length) break;
      const id = pending[0];
      const def = (order.labelDefs || []).find((d) => d.id === id) || (cur.allLabels || []).find((d) => d.id === id);
      const raw = (def && def.rawCode) || ('PSLABEL:' + id);
      await scanExpected('label ' + id, raw, null);
    }
    // 数字
    cur = await getState(info); order = cur.orders.find((o) => o.id === cur.activeOrderId);
    if (order && order.stage === 'awaiting_numeric') {
      await sleep(320);
      const nf = order.numericFields;
      if (RUN === 'master' && seq === 1) {
        const sm = await waitUi(page, (x) => x.modal.open && x.modal.fields.length >= 4, 2200, 'master modal 4');
        check('R-M4 master 首单 4 字段弹层：按 numericFields 顺序渲染、只读+无系统键盘、maxLength 来自数据、订单信息正确', sm.modal.open && sm.modal.fields.length === 4 && sm.modal.fields.map((f) => f.key).join(',') === nf.map((f) => f.key).join(',') && sm.modal.fields.every((f, i) => f.readonly && f.inputmode === 'none' && f.maxLength === nf[i].maxLength && f.value === '') && sm.modal.orderNo === order.orderNo && sm.modal.orderName === order.name && nf.every((f) => sm.order.text.includes(f.label)), { fields: sm.modal.fields.map((f) => f.key + '/' + f.maxLength), want: nf.map((f) => f.key + '/' + f.maxLength), missingLabels: nf.filter((f) => !sm.order.text.includes(f.label)).map((f) => f.label) });
        await shot(page, '00m-master-modal-4fields');
      }
      if (opts.psnumCount) {
        // 关闭弹层后逐张扫描 PSNUM 数字卡填前 N 个字段
        await clickEl(page, 'numericClose'); await sleep(150);
        let expectedSeq = nf.map((f) => String(f.value)).join('');
        for (let k = 0; k < opts.psnumCount; k++) {
          const digits = String(nf[k].value);
          // 一次仅扫一个数字；字段可能多位，需要逐位，但 PSNUM 只填当前格一位
          for (const ch of digits) {
            const rev0 = (await getState(info)).revision;
            await inputManual(page, 'PSNUM:' + ch);
            await sleep(200);
            const stt = await getState(info);
            if (stt.revision !== rev0) throw new Error('PSNUM sent an action!');
          }
        }
        await sleep(250);
        const sp = await snap(page);
        for (let k = 0; k < opts.psnumCount; k++) {
          const expectVal = String(nf[k].value);
          check(`R-PSNUM 数字卡本地填格字段 ${k + 1}（${nf[k].key}）`, sp.modal.fields[k] && sp.modal.fields[k].value === expectVal && sp.modal.open, { got: sp.modal.fields[k] && sp.modal.fields[k].value, want: expectVal, open: sp.modal.open });
        }
        // 剩余字段用九宫格（当前活动格应为第 psnumCount 个字段；若 PSNUM 已填满后续未填字段）
        for (let k = 0; k < nf.length; k++) {
          const curVal = sp.modal.fields[k] ? String(sp.modal.fields[k].value) : '';
          if (curVal === String(nf[k].value)) continue;
          // 若已有前缀，需先清空该格再重填
          if (curVal.length) await pressKeypad(page, 'back');
        }
      }
      if (opts.wrong) {
        // 清空 → 错误第一格 → 其余正确 → 确认
        const stNow = await getState(info);
        if (opts.psnumCount) await pressKeypad(page, 'clear');
        else await pressKeypad(page, 'clear');
        await typeDigits(page, opts.wrong === 'qty' ? (String(nf[0].value) === '9' ? '8' : '9') : String(nf[0].value));
        for (let i = 1; i < nf.length; i++) await typeDigits(page, String(nf[i].value));
        await sleep(120);
        const before = (await getState(info)).revision;
        await clickEl(page, 'numericConfirm');
        const rw = await waitState(info, (z) => z.revision > before, 6000, 'numeric wrong ' + seq);
        if (!rw) throw new Error('wrong numeric no change seq ' + seq);
        absorbEvents(rw);
        let sw = await waitUi(page, (x) => x.modal.open && x.modal.error && x.modal.penaltyVisible, 3200, 'ui numeric error ' + seq);
        if (!sw) sw = await snap(page);
        if (!(sw.toast.open && sw.toast.tone === 'fail')) {
          const tw0 = Date.now();
          while (Date.now() - tw0 < 5600) { await sleep(160); sw = await snap(page); if (sw.toast.open && sw.toast.tone === 'fail') break; }
        }
        const recent = rw.events.slice(-3);
        const ded = recent.find((e) => e.type === 'deducted');
        const actual = ded ? Math.abs(Number(ded.amount)) : 0;
        const mult = Number((await getState(info)).difficultyInfo?.penaltyMultiplier || 1);
        check(`R-NUM 订单${seq} 数字错误：实扣 = 1.00 × ${mult} = ¥${money(actual)}、弹层保留、内联脱敏、扣款条同步`, sw.modal.open && sw.modal.error && sw.modal.penaltyVisible && sw.modal.penaltyAmount === '−¥' + money(actual) && sw.modal.fields[0].value === (String(nf[0].value) === '9' ? '8' : '9') && sw.fb.open && sw.fb.tone === 'error' && sw.fb.amount === '−¥' + money(actual) && /扣款/.test(sw.fb.title) && !/应为|PSNUM|PSORD|PSSPEC|PSLABEL/.test(sw.modal.status + sw.fb.msg + sw.fb.title), { actual, fbTitle: sw.fb.title, fbMsg: sw.fb.msg, status: sw.modal.status, pen: sw.modal.penaltyAmount });
        if (seq === 1 && RUN === 'adv') await shot(page, '05b-numeric-error-real');
        if (seq === 7 && RUN === 'master') {
          const hasFail = recent.some((e) => e.type === 'event_fail' && e.outcome === 'error');
          check(`R-AUDIT1m 巡检期间数字错误：deducted + event_fail 同批产生（实扣 = 1.00 × ${mult} = ¥${money(actual)}）`, hasFail && !!ded && Math.abs(actual - 1.0 * mult) < 0.001, recent.map((e) => e.type + ':' + e.outcome + ':' + e.amount));
          check('R-AUDIT2m 巡检失败：红扣款反馈 + 柔和 fail toast 并存、event_fail 音效、不误播 scan_error、巡检卡不再显示（同单 bulletin 卡可保留）、脱敏', sw.fb.open && sw.fb.tone === 'error' && /扣款/.test(sw.fb.title) && sw.toast.open && sw.toast.tone === 'fail' && sw.pf.sounds.includes('event_fail') && !sw.pf.sounds.includes('scan_error') && (!sw.incident.open || sw.incident.type !== 'audit') && !RAW_RE.test(sw.fb.msg + sw.toast.msg + sw.toast.title + sw.modal.status), { fb: sw.fb.title + ' / ' + sw.fb.msg, toast: sw.toast.tone + ' / ' + sw.toast.title + ' / ' + sw.toast.msg.slice(0, 44), sounds: sw.pf.sounds.slice(-8), inc: sw.incident.type });
          await shot(page, '09m-audit-failed-deduct-and-event-fail');
        }
        // 清空，重填正确
        await pressKeypad(page, 'clear');
        for (let i = 0; i < nf.length; i++) await typeDigits(page, String(nf[i].value));
        await sleep(120);
        const sfix = await snap(page);
        check(`R-NUM 订单${seq} 错误后清空重填：错误样式消除、可确认`, !sfix.modal.error && !sfix.modal.penaltyVisible && sfix.modal.confirmAria === 'false' && sfix.modal.fields.map((f) => f.value).join('|') === nf.map((f) => String(f.value)).join('|'), { vals: sfix.modal.fields.map((f) => f.value), aria: sfix.modal.confirmAria });
      } else {
        for (let i = 0; i < nf.length; i++) await typeDigits(page, String(nf[i].value));
        await sleep(120);
      }
      const before = (await getState(info)).revision;
      await clickEl(page, 'numericConfirm');
      const r = await waitState(info, (z) => z.revision > before && (z.activeOrderId !== order.id || z.status !== 'Playing'), 7000, 'numeric ok ' + seq);
      if (!r) throw new Error('numeric ok no advance seq ' + seq);
      absorbEvents(r);
      await sleep(160);
    } else {
      // 无数字字段：最后一枚标签后订单可能已完成；等待推进
      const r = await waitState(info, (z) => z.activeOrderId !== order.id || z.status !== 'Playing', 3000, 'advance no-numeric ' + seq);
      if (r) absorbEvents(r);
    }
    orderDurations[seq] = Date.now() - t0;
  }

  // 完成各订单，穿插事件断言与截图（两个难度的订单1 均已在上面单独走完）
  const startSeq = 2;
  const endSeq = RUN === 'adv' ? 8 : 10;
  const bonusOrders = RUN === 'master' ? [2, 4, 9] : [2, 4, 7];
  for (let seq = startSeq; seq <= endSeq; seq++) {
    let cur = await getState(info);
    let order = cur.orders.find((o) => o.id === cur.activeOrderId);
    if (!order || order.seq !== seq) {
      // 可能上一单完成即全结束
      if (cur.status === 'Finished') break;
      cur = await waitState(info, (x) => { const o = x.orders.find((z) => z.id === x.activeOrderId); return o && o.seq === seq; }, 4000, 'wait active seq ' + seq);
      if (!cur) throw new Error('no active order ' + seq);
      cur = await getState(info); order = cur.orders.find((o) => o.id === cur.activeOrderId);
    }
    // 进入订单时：事件卡检查
    await sleep(320);
    let sNow = await snap(page);
    const inc0 = cur.activeIncident;
    if (seq === 2) {
      check('R28 加贴单：订单卡标明「临时新规加贴」+ 加贴标签 chip 样式 + 标签清单含加贴标签', order.extraLabels && order.extraLabels.length >= 1 && sNow.order.lchips.some((c) => c.extra) && /临时新规加贴/.test(sNow.order.extraNote) && order.labels.some((id) => order.extraLabels.includes(id)), { extra: order.extraLabels, extraChips: sNow.order.lchips.filter((c) => c.extra).map((c) => c.text), note: sNow.order.extraNote });
      await shot(page, '08-bulletin-order2-extra-label');
    }
    if (seq === 4) {
      // rush 倒计时（adv: seq4 rush; master: seq4 rush too）
      check('R29 加急件事件卡：rush 类型 + 倒计时可见（bonus 随强度）', inc0 && inc0.type === 'rush' && sNow.incident.open && sNow.incident.type === 'rush' && sNow.incident.timerOpen && /^\d{2}:\d{2}$/.test(sNow.incident.timer) && sNow.incident.bonus === '+¥' + money(inc0.bonus), { inc: inc0 && { type: inc0.type, bonus: inc0.bonus, sec: inc0.deadlineSeconds }, timer: sNow.incident.timer, bonus: sNow.incident.bonus });
      const t1 = sNow.incident.timer;
      const fill1 = sNow.incident.timerFill;
      await sleep(1350);
      const s2 = await snap(page);
      const toSec = (t) => { const m = /^(\d{2}):(\d{2})$/.exec(t || ''); return m ? (+m[1]) * 60 + (+m[2]) : -1; };
      check('R30 倒计时随真实时间递减（每秒刷新）且进度条宽度更新', /^\d{2}:\d{2}$/.test(s2.incident.timer) && toSec(s2.incident.timer) < toSec(t1) && s2.incident.timerOpen && !s2.incident.over, { t1, t2: s2.incident.timer, fill1, fill2: s2.incident.timerFill });
      await shot(page, '10-rush-countdown');
    }
    if (seq === 5 && RUN === 'adv') {
      check('R31 VIP 巡检事件卡：audit 类型 + 零失误挑战说明 + 奖励展示', inc0 && inc0.type === 'audit' && sNow.incident.open && sNow.incident.type === 'audit' && sNow.incident.tone === 'violet' && sNow.incident.auditOpen && !sNow.incident.timerOpen && sNow.incident.bonus === '+¥' + money(inc0.bonus), { inc: inc0 && { type: inc0.type, bonus: inc0.bonus }, card: { title: sNow.incident.title, bonus: sNow.incident.bonus } });
      await shot(page, '11-audit-incident-card');
    }
    if (seq === 7 && RUN === 'master') {
      // master 的订单 7 可同时激活 bulletin（加贴）与 audit（巡检）两项事件；state.activeIncident 只暴露其中一项（实测为 bulletin）。
      const activeOn7 = (cur.incidents || []).filter((i) => i.status === 'active');
      const activeAudit7 = activeOn7.some((i) => i.type === 'audit');
      const auditCardOk = inc0 && inc0.type === 'audit' && sNow.incident.open && sNow.incident.auditOpen && sNow.incident.bonus === '+¥' + money(inc0.bonus);
      const bulletinPlusAuditOk = inc0 && inc0.type === 'bulletin' && activeAudit7 && sNow.incident.open && sNow.incident.type === 'bulletin' && sNow.incident.extraOpen && sNow.incident.bonus === '+¥' + money(inc0.bonus);
      check('R31m VIP 巡检事件卡（master）：audit 与同单 bulletin 可同时激活，activeIncident 展示其中之一且与 state 一致', auditCardOk || bulletinPlusAuditOk, { inc: inc0 && { type: inc0.type, bonus: inc0.bonus }, activeOn7: activeOn7.map((i) => i.type + ':' + i.orderNo + ':' + i.bonus), bonus: sNow.incident.bonus });
      await shot(page, '11m-order7-incident-card');
    }
    const opts = {};
    if (RUN === 'adv') {
      if (seq === 2) { opts.psnumCount = 0; }
      if (seq === 5) { opts.wrongSpec = true; }
    } else {
      if (seq === 7) { opts.wrong = 'qty'; }
    }
    // 数字弹层信息（进入 awaiting_numeric 前后都可以断言）
    await completeCurrentOrder(seq, opts);

    // 完成后的状态与事件
    const after = await getState(info);
    await sleep(260);
    sNow = await snap(page);
    const evs = eventLog.filter((e) => e.seq > (after.events.find((e) => e.type === 'order_completed' && (e.orderSeq === seq || e.seq))?.seq || 0) - 20); // 仅作调试
    // 检查刚完成的订单
    const doneOrder = after.orders.find((o) => o.seq === seq);
    check(`R32 订单 ${seq} 完成（${doneOrder.name}）→ 状态/计件一致`, doneOrder.status === 'Completed' && doneOrder.stage === 'done' && after.completedOrders === seq && (after.status === 'Finished' || after.completedOrders === seq), { status: after.status, completed: after.completedOrders, earned: after.earned, eventBonus: after.eventBonus, deducted: after.deducted, net: after.net });
    if (bonusOrders.includes(seq)) {
      // 完成后应有 event_bonus（bulletin 2 / rush 4 / bulletin 7）
      const recentTypes = after.events.filter((e) => e.type === 'event_bonus').length;
      check(`R33 订单 ${seq} 完成触发事件奖励：event_bonus 入账、toast bonus + 轻礼花、event_bonus.wav`, recentTypes >= 1 && sNow.pf.events.includes('event_bonus:success') && sNow.pf.sounds.includes('event_bonus') && sNow.pf.toasts.some((t) => t.tone === 'bonus') && after.eventBonus > 0, { bonus: after.eventBonus, toasts: sNow.pf.toasts.map((t) => t.tone + ':' + t.title).slice(-4), sounds: sNow.pf.sounds.slice(-5), mini: sNow.miniConfetti });
      if (seq === 2 || seq === 4 || seq === 9) await shot(page, `12-event-bonus-order${seq}`);
    }
    if (seq === 5 && RUN === 'adv') {
      // audit 失败后的历史
      check('R34 VIP 巡检失败已记录：incidents 中 audit=failed，历史列表包含未达成项', after.incidents.some((i) => i.type === 'audit' && i.status === 'failed') && sNow.history.items.some((it) => /未达成/.test(it.text) || /巡检/.test(it.text)) && /audit|巡检/i.test(JSON.stringify(sNow.history.items)), sNow.history.items.map((x) => x.text.slice(0, 36)));
      await shot(page, '13-audit-failed-history', { scrollTo: 'incidentHistory' });
    }
    if (seq === 7 && RUN === 'master') {
      check('R34m VIP 巡检失败已记录（master）', after.incidents.some((i) => i.type === 'audit' && i.status === 'failed') && sNow.history.items.length >= 3, { items: sNow.history.items.length, inc: after.incidents.map((i) => i.type + ':' + i.status) });
    }
    if (seq === endSeq || after.status === 'Finished') {
      // 在 finish 截图之前，先核对结算数据
      await sleep(700);
      sNow = await snap(page);
      await auditFinish(sNow, after);
      await shot(page, '20-finish-top');
      await shot(page, '21-finish-events', { scrollTo: 'finishEvents' });
      await shot(page, '22-finish-bottom', { scrollTo: 'btnFinishReconnect' });
    }
  }
  // 收尾断言
  await sleep(500);
  const fin = await getState(info);
  const sf = await snap(page);
  await auditFinal(sf, fin);
  return { state: fin, snap: sf, eventLog, expect: EXPECT };
}

async function runMaster(page, info) {
  return await runAdv(page, info);
}

async function auditFinish(s, st) {
  const sumEarned = st.orders.reduce((a, o) => a + Number(o.pieceAmount || 0), 0);
  check('R40 结算页显示：评级 / 徽标 / 净收入 / 计件 / 事件奖励 / 扣款', s.finish.open && s.finish.grade === st.grade && s.finish.badge.length > 0 && s.finish.net === '¥' + money(st.net) && s.finish.earned === '+¥' + money(st.earned) && s.finish.bonus === '+¥' + money(st.eventBonus) && s.finish.deducted === '−¥' + money(st.deducted), { grade: s.finish.grade, net: s.finish.net, earned: s.finish.earned, bonus: s.finish.bonus, deducted: s.finish.deducted, st: { net: st.net, earned: st.earned, eventBonus: st.eventBonus, deducted: st.deducted, grade: st.grade } });
  check('R41 结算统计：完成单数 / 准确率 / 扣款次数 / 用时 / 星级与礼花', s.finish.orders === `${st.completedOrders} / ${st.totalOrders}` && Number(s.finish.accuracy.replace('%', '')) === Math.round(Number(st.accuracyPct)) && Number(s.finish.penalties) === st.penaltyCount && /\d{2}:\d{2}/.test(s.finish.time) && /\d+ 星评级/.test(s.finish.stars) && s.finishConfetti >= 0, { orders: s.finish.orders, acc: s.finish.accuracy, stAcc: st.accuracyPct, pen: s.finish.penalties, stars: s.finish.stars, confetti: s.finishConfetti });
  const resolved = (st.incidents || []).filter((i) => i.status === 'success' || i.status === 'failed');
  const okN = resolved.filter((i) => i.status === 'success').length;
  const failN = resolved.filter((i) => i.status === 'failed').length;
  check('R42 结算「事件奖励」区：事件奖励行 + 达成/未达成统计 + 明细列表（与 state.incidents 一致）', s.finish.eventsOpen && s.finish.eventsSummary === `达成 ${okN} · 未达成 ${failN}（共 ${resolved.length} 个事件）` && s.finish.incidents.length === resolved.length && okN >= 2 && failN >= 1 && s.finish.incidents.some((x) => x.status === 'failed' && /未达成/.test(x.text)) && s.finish.incidents.some((x) => x.status === 'success' && /已达成/.test(x.text)), { summary: s.finish.eventsSummary, items: s.finish.incidents.map((x) => x.status + '|' + x.text.slice(0, 34)), state: { okN, failN, n: resolved.length, bonus: st.eventBonus } });
  check('R43 结算页事件明细列出来源事件类型（加急件/临时新规/巡检）', s.finish.incidents.some((x) => /临时新规|加贴/.test(x.text)) && s.finish.incidents.some((x) => /加急件/.test(x.text)) && s.finish.incidents.some((x) => /巡检/.test(x.text)), s.finish.incidents.map((x) => x.text.slice(0, 26)));
  check('R44 结算页无 raw / 无横向溢出 / 无 JS 异常', !s.raw.text && s.bodyOverflowX <= 1 && page.exceptions.length === 0, { raw: s.raw, ox: s.bodyOverflowX, ex: page.exceptions.length });
}
async function auditFinal(s, st) {
  check('R45 最终状态：Finished、8/8 或 10/10、事件奖励与净收入公式成立', st.status === 'Finished' && st.completedOrders === st.totalOrders && Math.abs(st.net - (st.earned + st.eventBonus - st.deducted)) < 0.005 && s.finish.open, { status: st.status, completed: st.completedOrders + '/' + st.totalOrders, earned: st.earned, eventBonus: st.eventBonus, deducted: st.deducted, net: st.net, grade: st.grade, wrongScans: st.wrongScans, acc: st.accuracyPct });
  check('R46 结算后摄像头已释放（viewfinder 非 on、无媒体流）', s.cam.jobVf !== 'on', { jobVf: s.cam.jobVf });
  const res = { status: st.status, difficulty: st.difficulty, materialMode: st.materialMode, completed: `${st.completedOrders}/${st.totalOrders}`, earned: st.earned, eventBonus: st.eventBonus, deducted: st.deducted, net: st.net, penalties: st.penaltyCount, wrongScans: st.wrongScans, accuracyPct: st.accuracyPct, grade: st.grade, events: (st.events || []).length, incidents: (st.incidents || []).map((i) => ({ type: i.type, status: i.status, bonus: i.bonus, awarded: i.awarded, extra: i.extraLabelName || '' })), sounds: s.pf.sounds, toasts: s.pf.toasts.map((t) => t.tone + ':' + t.title), exceptions: page.exceptions.length, consoleErrors: consoleErrors(page).slice(0, 5) };
  console.log('SUMMARY ' + JSON.stringify(res));
}

(async () => {
  fs.mkdirSync(SHOTS, { recursive: true });
  let info = null;
  const difficulty = RUN === 'adv' ? 'advanced' : 'master';
  const materialMode = RUN === 'adv' ? 'physical' : 'digital';
  const needNumeric = RUN === 'adv' ? 3 : 4;
  // 首单需带足够数字字段以覆盖本脚本的九宫格/PSNUM/错扣断言；随机订单不满足时重建会话（会 abandon 自己的上一候选会话）
  for (let attempt = 1; attempt <= 14 && !info; attempt++) {
    const cand = await loginAndCreate(difficulty, materialMode);
    const jr = await fetch(`${BASE}/PackSort/api/scan/join`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ roomCode: cand.roomCode, key: cand.scannerKey }) });
    const jj = await jr.json();
    if (!jr.ok || !jj.ok) throw new Error('join failed HTTP ' + jr.status + ' ' + JSON.stringify(jj).slice(0, 160));
    const s0 = jj.state || await getState(cand);
    const first = s0.orders.find((o) => o.id === s0.activeOrderId) || s0.orders[0];
    const nfCount = first && Array.isArray(first.numericFields) ? first.numericFields.length : 0;
    console.log(`  [create attempt ${attempt}] room=${cand.roomCode} first=${first ? first.orderNo + ' ' + first.name : '?'} numeric=${nfCount}`);
    if (nfCount >= needNumeric) { info = cand; info.joinedState = s0; }
  }
  if (!info) throw new Error(`未能创建首单含 >=${needNumeric} 个数字字段的会话`);
  fs.writeFileSync(path.join(ROOT, RUN === 'adv' ? 'real-advphys-create.json' : 'real-master-create.json'), JSON.stringify(info, null, 2));
  console.log('SESSION ' + RUN + ' room=' + info.roomCode + ' sid=' + info.sessionId + ' url=' + info.scanUrl);
  const browser = await Browser.launch();
  let out = null, err = null;
  try {
    const page = await browser.newPage({ width: 390, height: 844 });
    // 将 page 的实时数组暴露给 audit 函数（auditFinish/auditFinal 使用全局 page）
    globalThis.page = page;
    if (RUN === 'adv') out = await runAdv(page, info);
    else out = await runMaster(page, info);
    const st = await getState(info);
    fs.writeFileSync(path.join(ROOT, `real-${RUN}-final-state.json`), JSON.stringify(st, null, 2));
  } catch (e) {
    err = e && e.stack || String(e);
    console.log('FATAL ' + err);
  } finally {
    try { await browser.close(); } catch (e) { /* ignore */ }
  }
  const summary = { run: RUN, pass, fail, total: pass + fail, error: err, results };
  fs.writeFileSync(path.join(ROOT, `real-${RUN}-result.json`), JSON.stringify(summary, null, 2));
  console.log(`REAL_RESULT ${RUN} pass=${pass} fail=${fail} total=${pass + fail}` + (err ? ' ERROR' : ''));
  process.exit(err || fail ? 1 : 0);
})();
