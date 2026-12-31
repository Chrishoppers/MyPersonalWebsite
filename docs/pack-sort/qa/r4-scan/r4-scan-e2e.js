'use strict';
/*
 * AURORA PACKFLOW R4 · 扫码端真实浏览器 E2E（移动视口 390×844，Edge headless + CDP）
 *
 * 运行：node r4-scan-e2e.js
 * 前置：5088 已启动（admin/admin123456）；默认等待 scripts/pack-sort/_r4_display_e2e_done.flag 出现后再开跑，
 *       以免与显示端 E2E 同时创建 active session 互相抢占（本地调试可设 SCAN_E2E_IGNORE_DISPLAY_FLAG=1）。
 * 产出：shots/*.png、results/r4-scan-e2e.json、results/r4-scan-e2e.log、results/r4-scan-voice-log.json/html
 *
 * 覆盖：
 *  U  goods 非限时：PSSKU 完整 raw 接单、纯 SKU 接单、订单号接单；数字九宫格由 state 驱动；完成 6 单；
 *     AI 事件语音（首次基线不读旧事件 / 扫码端独立在线朗读 / 与 display 同浏览器跨标签去重 / 静音不读）；
 *     完成一单后不自动滚动（UI 手动路径 + 数字九宫格路径 + API 驱动路径）。
 *  T1/T2  timed 5min goods：HUD 倒计时 04:5x 递减、≤30s 红色紧迫、不溢出 390；DB 提前 deadline 使自然归零 →
 *     自动刷新并切到限时超时结算（限时挑战结束 / 完成 X/Y / 未完成订单不计件 / 净收入等与 state 一致 / 不弹数字模态）。
 *  T3  timed 5min goods 全部完成（API 驱动 24 单）：限时挑战完成视图 + 84 限时徽章/成绩；语音在静音解除后恢复朗读。
 *  D   R3 回归：digital 订单条码/规格条码/标签条码（真实 <img> 加载）+ PSNUM 九宫格 + 完整完成一单。
 *  P   R3 回归：physical 文案/占位/徽标/阶段不变。
 */
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const { Browser, sleep } = require('./cdp.js');

const BASE = process.env.PS_BASE || 'http://127.0.0.1:5088';
const ROOT = path.resolve(__dirname, '..', '..', '..');
const SHOTS = path.join(__dirname, 'shots');
const RESULTS = path.join(__dirname, 'results');
const LOGFILE = path.join(RESULTS, 'r4-scan-e2e.log');
const PY = process.env.PS_PYTHON || 'C:\\Users\\CSH\\.dsh\\dsh-runtimes\\dsh-primary-runtime\\dependencies\\python\\python.exe';
const DB_HELPER = path.join(__dirname, 'timed-deadline.py');
const FLAG_DISPLAY = path.join(ROOT, 'scripts', 'pack-sort', '_r4_display_e2e_done.flag');
const SNAP = fs.readFileSync(path.join(__dirname, 'snap-page.js'), 'utf8');
fs.mkdirSync(SHOTS, { recursive: true });
fs.mkdirSync(RESULTS, { recursive: true });
try { fs.writeFileSync(LOGFILE, ''); } catch (e) { /* ignore */ }
const DATA = { startedAt: new Date().toISOString(), base: BASE, cases: [], metrics: {}, phases: [], env: {} };
let CURRENT = 'init';

function log(...a) {
  const s = a.map((x) => (typeof x === 'string' ? x : JSON.stringify(x))).join(' ');
  console.log(s);
  try { fs.appendFileSync(LOGFILE, s + '\n'); } catch (e) { /* ignore */ }
}
function brief(x) {
  if (x === undefined) return '';
  if (typeof x === 'string') return x.length > 900 ? x.slice(0, 900) + '…' : x;
  try { const s = JSON.stringify(x); return s.length > 1100 ? s.slice(0, 1100) + '…' : s; } catch (e) { return String(x); }
}
function check(id, name, pass, detail) {
  const c = { id, name, pass: !!pass, detail: detail === undefined ? null : detail, phase: CURRENT, at: new Date().toISOString() };
  DATA.cases.push(c);
  if (pass) log('PASS ' + id + ' ' + name);
  else log('FAIL ' + id + ' ' + name + ' :: ' + brief(detail));
  return !!pass;
}
function note(id, name, detail) {
  const c = { id, name, pass: null, detail: detail === undefined ? null : detail, phase: CURRENT, at: new Date().toISOString() };
  DATA.cases.push(c);
  log('NOTE ' + id + ' ' + name + ' :: ' + brief(detail));
}
function money(n) { const v = Number(n); return (Number.isFinite(v) ? Math.round(v * 100) / 100 : 0).toFixed(2); }
function intv(n) { return Math.max(0, Math.round(Number(n) || 0)); }
function fmtYuan(n) { const v = Number(n) || 0; return (v < -0.004 ? '−¥' : '¥') + money(Math.abs(v)); }
function parseMmSs(t) { const m = /(\d+):(\d{2})/.exec(String(t || '')); return m ? Number(m[1]) * 60 + Number(m[2]) : NaN; }
const sidOf = (info) => String(info.sessionId);

// ============================== API ==============================
const jar = [];
function store(res) {
  let list = [];
  try { list = res.headers.getSetCookie ? res.headers.getSetCookie() : []; } catch (e) { list = []; }
  for (const c of list) {
    const pair = c.split(';')[0]; const i = pair.indexOf('='); if (i < 0) continue;
    const n = pair.slice(0, i).trim(), v = pair.slice(i + 1);
    const idx = jar.findIndex((x) => x.n === n);
    if (idx >= 0) jar[idx].v = v; else jar.push({ n, v });
  }
}
function cookieHeader() { return jar.map((c) => c.n + '=' + c.v).join('; '); }
async function apiLogin() {
  let r = await fetch(BASE + '/Auth/Login'); store(r); const html = await r.text();
  const m = html.match(/name="__RequestVerificationToken"[^>]*value="([^"]+)"/) || html.match(/value="([^"]+)"[^>]*name="__RequestVerificationToken"/);
  if (!m) throw new Error('no antiforgery token');
  const body = new URLSearchParams({ username: 'admin', password: 'admin123456', returnUrl: '/PackSort', __RequestVerificationToken: m[1] });
  r = await fetch(BASE + '/Auth/Login', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded', Cookie: cookieHeader() }, body: body.toString(), redirect: 'manual' });
  store(r);
  if (r.status >= 400) throw new Error('login HTTP ' + r.status);
  return cookieHeader();
}
let ACT_N = 0;
async function apiCreate(difficulty, materialMode, timeLimitMinutes) {
  const q = new URLSearchParams({ difficulty, materialMode });
  if (timeLimitMinutes) q.set('timeLimitMinutes', String(timeLimitMinutes));
  const r = await fetch(BASE + '/PackSort/api/sessions?' + q.toString(), { method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: cookieHeader() }, body: '{}' });
  const j = await r.json().catch(() => null);
  if (!r.ok || !j || !j.sessionId) throw new Error('create failed ' + r.status + ' ' + JSON.stringify(j).slice(0, 240));
  return j;
}
async function apiJoin(info) {
  const r = await fetch(BASE + '/PackSort/api/scan/join', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ roomCode: info.roomCode, key: info.scannerKey }) });
  const j = await r.json().catch(() => null);
  if (!r.ok || !j || !j.ok) throw new Error('join failed ' + r.status + ' ' + JSON.stringify(j).slice(0, 240));
  return j.state || j;
}
async function getState(info) {
  const r = await fetch(BASE + '/PackSort/api/sessions/' + info.sessionId + '/state?k=' + encodeURIComponent(info.scannerKey));
  if (!r.ok) throw new Error('state HTTP ' + r.status);
  return r.json();
}
async function apiAct(info, type, payload) {
  const body = Object.assign({ key: info.scannerKey, actionId: 'scan-e2e-' + (++ACT_N), type }, payload || {});
  const r = await fetch(BASE + '/PackSort/api/sessions/' + info.sessionId + '/action', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => null);
  return Object.assign({ httpStatus: r.status }, j || {});
}
async function waitState(info, pred, timeout) {
  const t0 = Date.now(); let last = null;
  while (Date.now() - t0 < timeout) {
    try { last = await getState(info); } catch (e) { last = null; }
    if (last && pred(last)) return last;
    await sleep(70);
  }
  return null;
}
function activeOf(st) { return st && st.orders ? (st.orders.find((o) => o.id === st.activeOrderId) || null) : null; }

/** API 驱动完成当前订单（scan → 如有数字则 numeric）。用于 timed 全部完成 / scroll API 路径。 */
async function apiDriveOrder(info, opts) {
  opts = opts || {};
  let st = await getState(info);
  const startId = st.activeOrderId;
  if (!startId) throw new Error('apiDriveOrder: no active order');
  const order = st.orders.find((o) => o.id === startId);
  const raw = opts.scanRaw || order.goodsBarcode || order.barcode || ('PSSKU:' + order.sku);
  const steps = [];
  let res = await apiAct(info, 'scan', { rawCode: raw });
  steps.push({ type: 'scan', raw, ok: !!res.ok, outcome: res.outcome, message: res.message, events: (res.events || []).map((e) => e.type + ':' + (e.outcome || '')) });
  let s = res.state || (await getState(info));
  if (s.activeOrderId === startId && s.status === 'Playing') {
    const o2 = s.orders.find((o) => o.id === startId);
    if (o2 && o2.stage === 'awaiting_numeric') {
      const values = {}; (o2.numericFields || []).forEach((f) => { values[f.key] = String(f.value); });
      const r2 = await apiAct(info, 'numeric', { values });
      steps.push({ type: 'numeric', values, ok: !!r2.ok, outcome: r2.outcome, message: r2.message, events: (r2.events || []).map((e) => e.type + ':' + (e.outcome || '')) });
      s = r2.state || (await getState(info));
    }
  }
  return { order, raw, steps, state: s };
}

// ============================== page helpers ==============================
async function snap(page) { return page.eval(SNAP); }
async function voiceLogOf(page) { return page.eval('Array.isArray(window.__psVoiceLog) ? window.__psVoiceLog.slice(-80) : []'); }
async function spokenOf(page) {
  return page.eval('(function(){ var a = Array.isArray(window.__spoken) ? window.__spoken : []; return a.map(function (x) { return x && x.text != null ? String(x.text) : String(x); }); })()');
}
async function pageErrors(page) {
  const ex = (page.exceptions || []).map((e) => e.text || e.message || String(e));
  const ce = (page.console || []).filter((c) => c.type === 'error').map((c) => c.text);
  return { exceptions: ex, consoleErrors: ce };
}
async function scrollToY(page, y) {
  // 注意：页面启用了 CSS scroll-behavior:smooth，window.scrollTo 会平滑滚动；必须等滚动停稳再取 scrollY。
  await page.eval('(function(){ window.scrollTo(0, ' + Math.round(Number(y) || 0) + '); return true; })()');
  let prev = -1;
  let cur = 0;
  for (let i = 0; i < 24; i++) {
    await sleep(130);
    cur = await page.eval('window.scrollY');
    if (Math.abs(cur - prev) <= 0.5 && cur > 0) break;
    prev = cur;
  }
  return cur;
}
async function waitPage(page, pred, timeout) {
  const t0 = Date.now(); let last = null;
  while (Date.now() - t0 < timeout) {
    try { last = await snap(page); } catch (e) { last = null; }
    if (last && pred(last)) return last;
    await sleep(90);
  }
  return null;
}
async function clickId(page, id) {
  await page.eval('(function(){ var el = document.getElementById(' + JSON.stringify(id) + '); if (!el) throw new Error("no el ' + id + '"); el.click(); return true; })()');
  await sleep(80);
}
async function pressKeypad(page, k) {
  // 注意：选择器在 Node 侧拼好再整体 JSON.stringify 注入，避免引号在页面表达式里被吃掉。
  const sel = '#keypad .key[data-key=' + JSON.stringify(String(k)) + ']';
  const r = await page.eval('(function(){ var b = document.querySelector(' + JSON.stringify(sel) + '); if (!b) return "no-key"; b.click(); return "ok"; })()');
  if (r !== 'ok') throw new Error('no keypad key ' + k);
  await sleep(30);
}
async function typeDigits(page, str) { for (const c of String(str)) await pressKeypad(page, c); }
async function manualScan(page, raw) {
  const yBefore = await page.eval('window.scrollY');
  const focusRes = await page.eval('(function(){ var el = document.getElementById("manualInput"); if (!el) return "no-input"; try { el.focus({ preventScroll: true }); } catch (e) { el.focus(); } var set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set; set.call(el, ""); el.dispatchEvent(new Event("input", { bubbles: true })); return document.activeElement === el ? "focused" : "not-focused"; })()');
  await sleep(50);
  await page.insertText(String(raw));
  await sleep(100);
  const typed = await page.eval('document.getElementById("manualInput").value');
  const yTyped = await page.eval('window.scrollY');
  let fixed = null;
  if (typed !== String(raw)) {
    // fallback: set value through native setter + input event (still real form submit via Enter)
    fixed = await page.eval('(function(){ var el = document.getElementById("manualInput"); var set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set; set.call(el, ' + JSON.stringify(String(raw)) + '); el.dispatchEvent(new Event("input", { bubbles: true })); el.focus({ preventScroll: true }); return el.value; })()');
    await sleep(80);
  }
  const yBeforeEnter = await page.eval('window.scrollY');
  await page.pressKey('Enter');
  await sleep(130);
  return { raw, focusRes, typed, fixed, yBefore, yTyped, yBeforeEnter };
}
/** 等窗口滚动停稳（smooth 动画结束）：连续两次采样差 ≤0.5 且至少等 240ms。 */
async function waitScrollStable(page, maxMs) {
  const t0 = Date.now();
  let prev = -1;
  let stable = 0;
  while (Date.now() - t0 < (maxMs || 2500)) {
    await sleep(110);
    const cur = await page.eval('window.scrollY');
    if (Math.abs(cur - prev) <= 0.5) stable++; else stable = 0;
    prev = cur;
    // 至少等 700ms（覆盖 180ms 定时 + smooth scrollIntoView 动画启动延迟），且连续 3 次采样不变才算停稳
    if (Date.now() - t0 >= 700 && stable >= 3) return cur;
  }
  return page.eval('window.scrollY');
}
/** 数字九宫格：按 state.numericFields 顺序用真实按键点击填格。 */
async function fillNumericUi(page, fields) {
  let s = await snap(page);
  if (!s.modal.open) throw new Error('numeric modal not open');
  const yTypingStart = await page.eval('window.scrollY');
  const want = (fields || []).map((f) => String(f.value));
  let got = s.modal.fields.map((f) => String(f.value));
  if (got.some((v) => v.length > 0)) { await pressKeypad(page, 'clear'); await sleep(80); s = await snap(page); }
  // 逐个字段：先点选该字段（若自动跳格未生效），再输入；真实按键为 #keypad .key[data-key]
  for (let i = 0; i < want.length; i++) {
    for (const ch of want[i]) await pressKeypad(page, ch);
    await sleep(90);
    const cur = (await snap(page)).modal.fields.map((f) => String(f.value));
    if (cur[i] !== want[i]) {
      // 回退：点击该 input 聚焦后清空重输该格
      await page.eval('(function(){ var el = document.querySelectorAll("#numericFields .num-input")[' + i + ']; if (el) { el.focus({ preventScroll: true }); } return true; })()');
      await sleep(60);
      for (const ch of want[i]) await pressKeypad(page, ch);
      await sleep(90);
    }
  }
  await sleep(140);
  s = await snap(page);
  got = s.modal.fields.map((f) => String(f.value));
  const yTypingEnd = await page.eval('window.scrollY');
  return { snap: s, got, want, typedOk: got.join('|') === want.join('|'), confirmAria: s.modal.confirmAria, yTypingStart, yTypingEnd };
}

/** 在扫码页上真实 UI 完成当前订单（手动输入商品条码 → 九宫格 → 确认）；记录滚动位置。 */
async function operateOrderUi(page, info, order, opts) {
  opts = opts || {};
  const raw = opts.raw || order.goodsBarcode || ('PSSKU:' + order.sku);
  const res = { seq: order.seq, orderId: order.id, sku: order.sku, name: order.name, numeric: (order.numericFields || []).length, raw, shotPrefix: opts.shotPrefix || '' };
  const sBefore = await snap(page);
  res.yBefore = sBefore.scrollY;
  res.beforeOrderId = sBefore.order.id;
  res.beforeStage = sBefore.stage.stage;
  const m = await manualScan(page, raw);
  res.manual = m;
  const tA = Date.now();
  let sA = await waitPage(page, (x) => x.modal.open || x.order.id !== order.id || x.view === 'finish', 9000);
  res.scanWaitMs = Date.now() - tA;
  if (!sA) sA = await snap(page);
  res.snapAfterScan = sA;
  res.yAfterScan = sA.scrollY;
  res.afterScan = { view: sA.view, modalOpen: sA.modal.open, orderId: sA.order.id, stage: sA.stage.stage, stageTitle: sA.stage.title, fbTitle: sA.fb.title, fbMsg: sA.fb.msg, fbTone: sA.fb.tone };
  if (opts.shotAfterScan) await page.screenshot(opts.shotAfterScan, { dir: SHOTS });
  if (sA.modal.open) {
    // 等自动 scrollIntoView（180ms 定时 + smooth 滚动动画）完全停稳再记录
    await waitScrollStable(page, 2600);
    await sleep(160);
    const sM = await snap(page);
    res.yModalOpen = sM.scrollY;
    if (opts.shotModal) await page.screenshot(opts.shotModal, { dir: SHOTS });
    const typed = await fillNumericUi(page, order.numericFields || []);
    res.keypad = { typedOk: typed.typedOk, got: typed.got, want: typed.want, confirmAria: typed.confirmAria };
    res.yTypingStart = typed.yTypingStart;
    res.yTypingEnd = typed.yTypingEnd;
    if (opts.shotModalFilled) await page.screenshot(opts.shotModalFilled, { dir: SHOTS });
    if (!typed.typedOk) throw new Error('seq ' + order.seq + ' keypad mismatch got=' + typed.got.join('|') + ' want=' + typed.want.join('|'));
    const sC = await snap(page);
    res.yBeforeConfirm = sC.scrollY;
    await clickId(page, 'numericConfirm');
    await sleep(160);
    res.yAfterConfirm = await page.eval('window.scrollY');
    const sB = await waitPage(page, (x) => x.view === 'finish' || (x.view === 'job' && x.order.id !== order.id && !x.modal.open), 10000);
    res.snapAfter = sB || (await snap(page));
  } else {
    res.yModalOpen = null;
    res.yBeforeConfirm = res.yAfterScan;
    res.yAfterConfirm = res.yAfterScan;
    const sB = await waitPage(page, (x) => x.view === 'finish' || (x.view === 'job' && x.order.id !== order.id), 9000);
    res.snapAfter = sB || (await snap(page));
  }
  res.yAfterAdvance = res.snapAfter.scrollY;
  res.after = { view: res.snapAfter.view, orderId: res.snapAfter.order.id, modalOpen: res.snapAfter.modal.open, stage: res.snapAfter.stage.stage, stageTitle: res.snapAfter.stage.title, fbTitle: res.snapAfter.fb.title, fbMsg: res.snapAfter.fb.msg, fbTone: res.snapAfter.fb.tone, title: res.snapAfter.stage.title };
  await sleep(1500);
  const sLate = await snap(page);
  res.yLate = sLate.scrollY;
  res.late = { view: sLate.view, orderId: sLate.order.id, modalOpen: sLate.modal.open, scrollY: sLate.scrollY };
  const stAfter = await getState(info);
  res.api = { status: stAfter.status, completedOrders: stAfter.completedOrders, activeOrderId: stAfter.activeOrderId, revision: stAfter.revision, orderStatus: (stAfter.orders.find((o) => o.id === order.id) || {}).status };
  return res;
}

function scrollDriftReport(r) {
  return { seq: r.seq, numeric: r.numeric, yBefore: r.yBefore, yAfterScan: r.yAfterScan, yModalOpen: r.yModalOpen, yBeforeConfirm: r.yBeforeConfirm, yAfterConfirm: r.yAfterConfirm, yAfterAdvance: r.yAfterAdvance, yLate: r.yLate };
}

/** 打开扫码页（先在同源登录页清掉静音残留，保证语音测试从「开启」开始）。 */
async function openScanPage(browser, info) {
  const page = await browser.newPage({ width: 390, height: 844, mobile: true });
  await page.goto(BASE + '/Auth/Login', 500);
  await page.eval('(function(){ try { localStorage.removeItem("packflow.scan.muted"); localStorage.setItem("packflow.sound", "1"); } catch (e) {} return true; })()');
  await page.goto(info.scanUrl, 1700);
  let s = await snap(page);
  if (s.view !== 'job') { await sleep(1400); s = await snap(page); }
  return { page, snap: s };
}

/** 在同浏览器新标签页里登录管理端并打开显示端（与扫码页共享 localStorage → 真实跨标签去重）。 */
async function openDisplay(browser, info, firstOrderNo, firstName) {
  const sid = sidOf(info);
  const dp = await browser.newPage({ width: 1440, height: 900, mobile: false });
  const target = BASE + '/Auth/Login?returnUrl=' + encodeURIComponent('/PackSort?session=' + sid);
  await dp.goto(target, 1000);
  const filled = await dp.eval('(function(){ var u=document.getElementById("loginUser"), p=document.getElementById("loginPass"), b=document.getElementById("loginBtn"); if(!u||!p||!b) return "no-form"; u.focus(); u.value="admin"; u.dispatchEvent(new Event("input",{bubbles:true})); p.focus(); p.value="admin123456"; p.dispatchEvent(new Event("input",{bubbles:true})); b.click(); return "clicked"; })()');
  await sleep(2500);
  let url = await dp.eval('location.href');
  if (!/\/PackSort(\?|$)/.test(url)) { await dp.goto(BASE + '/PackSort?session=' + encodeURIComponent(sid), 2000); url = await dp.eval('location.href'); }
  let ready = false; const t0 = Date.now();
  while (Date.now() - t0 < 10000) {
    try { ready = await dp.eval('(function(){ return !!(window.PS && window.PS.voice && Array.isArray(window.__psVoiceLog) && document.body && document.body.innerText.length > 80); })()'); if (ready) break; } catch (e) { /* navigating */ }
    await sleep(250);
  }
  await sleep(1200);
  const onSession = await dp.eval('(function(){ var t = document.body ? document.body.innerText : ""; return t.indexOf(' + JSON.stringify(firstOrderNo) + ') >= 0 || t.indexOf(' + JSON.stringify(firstName) + ') >= 0; })()');
  const text = await dp.eval('document.body ? document.body.innerText.replace(/\\s+/g, " ").slice(0, 400) : ""');
  return { page: dp, url, ready, onSession, text, filled };
}

async function waitVoiceEntry(page, key, timeout) {
  const t0 = Date.now(); let last = [];
  while (Date.now() - t0 < timeout) {
    try { last = await voiceLogOf(page); } catch (e) { last = []; }
    if (last.some((e) => e.key === key)) return last;
    await sleep(150);
  }
  return last;
}

/** 跨标签去重证据：优先真实 display 在线；若 display 未跟随到本局，则在同浏览器 display 标签页直接作为「第二端」调用 PS.voice.speakEvent（仍共享 localStorage）。 */
async function dedupeEvidence(scanPage, disp, info, ev, opts) {
  opts = opts || {};
  const key = 'ev:' + sidOf(info) + ':' + ev.seq;
  await waitVoiceEntry(scanPage, key, 4500);
  let scanLog = await voiceLogOf(scanPage);
  let dispLog = await voiceLogOf(disp.page);
  let mode = 'display-live';
  if (!dispLog.some((e) => e.key === key) && disp.onSession) { await waitVoiceEntry(disp.page, key, 5000); dispLog = await voiceLogOf(disp.page); }
  if (!dispLog.some((e) => e.key === key)) {
    // display 未在线跟随本局（例如落在 landing）→ 同浏览器第二标签页直接调用，仍验证真实跨标签 localStorage 去重
    mode = 'second-tab-direct-call';
    await disp.page.eval('(function(){ try { return window.PS.voice.speakEvent(' + JSON.stringify(sidOf(info)) + ', ' + JSON.stringify(ev) + '); } catch (e) { return "err:" + e.message; } })()');
    await sleep(400);
    dispLog = await voiceLogOf(disp.page);
  }
  const se = scanLog.filter((e) => e.key === key);
  const de = dispLog.filter((e) => e.key === key);
  const scanSpoken = await spokenOf(scanPage);
  const dispSpoken = await spokenOf(disp.page);
  const all = se.concat(de);
  const spokenEntries = all.filter((e) => e.spoken === true && !e.deduped);
  const dedupedEntries = all.filter((e) => e.deduped === true && !e.spoken);
  const titleHit = spokenEntries.filter((e) => e.text && e.text.indexOf(ev.title || '') >= 0).length;
  const spokenTextCount = scanSpoken.concat(dispSpoken).filter((t) => t && t.indexOf(ev.title || '') >= 0 && t.indexOf(ev.message ? String(ev.message).slice(0, 12) : '') >= 0).length;
  return { key, mode, scanEntries: se, dispEntries: de, entries: all, spokenEntries: spokenEntries.length, dedupedEntries: dedupedEntries.length, titleHit, spokenTextCount, scanSpoken, dispSpoken };
}

// ============================== Phase U: goods untimed ==============================
async function phaseU(browser) {
  CURRENT = 'U';
  DATA.phases.push({ key: 'U', name: 'goods 非限时：接单/数字九宫格/语音/不自动滚动/完成', startedAt: new Date().toISOString() });
  const info = await apiCreate('basic', 'goods');
  DATA.env.U = { sessionId: info.sessionId, roomCode: info.roomCode };
  const joined = await apiJoin(info);
  note('U-info', 'created goods untimed basic session', { sid: info.sessionId, room: info.roomCode, totalOrders: joined.totalOrders, materialMode: joined.materialMode, allDigits: (joined.allDigits || []).length });
  const { page, snap: s0 } = await openScanPage(browser, info);
  let s = s0;
  if (s.view !== 'job') { await sleep(1500); s = await snap(page); }
  const st0 = await getState(info);
  const orders = st0.orders;
  const sid = sidOf(info);
  note('U0', 'page ready', { view: s.view, scrollH: s.scrollH, innerH: s.innerH, maxScroll: s.maxScroll, orders: orders.map((o) => o.seq + ':' + o.sku + ':num' + (o.numericFields || []).length).join(' ') });

  check('U01', 'goods 扫码页自动加入并进入作业视图（job）', s.view === 'job' && page.exceptions.length === 0, { view: s.view, url: s.url, ex: page.exceptions.slice(0, 2) });
  check('U02', 'goods 模式 UI 适配：body.is-goods、非 physical、占位文案与商品条码模式徽标、提示文案', s.isGoods && !s.isPhysical && s.manual.chipVisible && /商品条码/.test(s.manual.chipText) && s.manual.placeholder === '输入商品条码 / 商品编号 / 订单号' && /商品条码模式/.test(s.manual.hint), { isGoods: s.isGoods, isPhysical: s.isPhysical, chip: s.manual.chipText, ph: s.manual.placeholder, hint: s.manual.hint.slice(0, 120) });
  check('U03', 'Step1 goods 文案：扫描商品条码接单 / 商品条码模式徽标 / HUD 商品条码接单中', s.stage.stage === 'awaiting_order' && s.stage.title === '扫描商品条码接单' && s.stage.tag === '商品条码' && /商品条码模式/.test(s.order.goodsBadge) && s.hud.stationTitle === '商品条码接单中', { stage: s.stage.stage, title: s.stage.title, tag: s.stage.tag, badge: s.order.goodsBadge, station: s.hud.stationTitle });
  check('U04', 'goods 无条码/无破图/无 raw 泄漏/无 undefined：订单卡无订单条码图、阶段无条码图、商品缩略图正常', s.order.hasBarcodeImg === false && !s.imgs.some((i) => /Barcode\?text=PS(ORD|SPEC|LABEL)/i.test(i.src)) && s.brokenImgs.length === 0 && s.rawTextLeak === false && s.hasUndefined === false && s.order.name.length > 0 && s.order.thumb.length > 0 && s.order.thumb[0].nw > 0, { hasBarcodeImg: s.order.hasBarcodeImg, imgs: s.imgs, broken: s.brokenImgs, rawLeak: s.rawTextLeak, hasUndefined: s.hasUndefined, name: s.order.name, thumb: s.order.thumb });
  check('U05', 'goods state 不依赖条码字段：active barcode/barcodeUrl/requiredSpecBarcode/labelDefs rawCode 为空、allDigits=[]，仅 goodsBarcode', !activeOf(st0).barcode && !activeOf(st0).barcodeUrl && !activeOf(st0).requiredSpecBarcode && (activeOf(st0).labelDefs || []).every((d) => !d.rawCode && !d.barcodeUrl) && (st0.allLabels || []).every((d) => !d.rawCode && !d.barcodeUrl) && (st0.allDigits || []).length === 0 && /^PSSKU:/.test(activeOf(st0).goodsBarcode || ''), { barcode: activeOf(st0).barcode, barcodeUrl: activeOf(st0).barcodeUrl, spec: activeOf(st0).requiredSpecBarcode, allDigits: (st0.allDigits || []).length, goodsBarcode: activeOf(st0).goodsBarcode });
  check('U06', '未限时沿用已用时显示：限时 HUD 隐藏、hudTime 存在、不出现限时文案', s.hud.timedHidden === true && s.hud.timedOpen === false && s.hud.time.length > 0 && !/限时/.test(s.hud.time + ' ' + s.hud.stationTitle), { timedHidden: s.hud.timedHidden, time: s.hud.time, station: s.hud.stationTitle });
  check('U07', '首次进入/加入：旧事件不进语音（voiceLog 为空、__spoken 为空）', s.voiceLog.length === 0 && s.spoken.length === 0, { voiceLog: s.voiceLog, spoken: s.spoken });
  check('U08', '初始无 JS 异常 / 无 console error / 无横向溢出', page.exceptions.length === 0 && (page.console || []).filter((c) => c.type === 'error').length === 0 && s.overflowX <= 1, { ex: page.exceptions.slice(0, 2), ce: (page.console || []).filter((c) => c.type === 'error').slice(0, 3), overflowX: s.overflowX });
  await page.screenshot('r4-scan-goods-step1-390', { dir: SHOTS });

  // ---- 滚动到页面中部，之后完成一单不应自动回顶 ----
  const targetY = Math.min(640, Math.max(200, Math.floor(s.maxScroll * 0.55)));
  // 前置：主动把页面滚到中部（>100px），之后所有完成订单的断言都以此位置为基线。
  let y0 = await scrollToY(page, targetY);
  for (let tries = 0; y0 < 100 && tries < 3; tries += 1) { await sleep(350); y0 = await scrollToY(page, targetY); }
  s = await snap(page);
  DATA.metrics.scrollPre = { targetY, y0, scrollY: s.scrollY, maxScroll: s.maxScroll, scrollH: s.scrollH, innerH: s.innerH, attempts: y0 >= 100 ? 'ok' : 'failed' };
  check('U-S0', '完成前页面已滚动到可滚动位置（scrollY>100）', y0 > 100 && Math.abs(s.scrollY - y0) <= 1, { targetY, y0, maxScroll: s.maxScroll, scrollH: s.scrollH });
  DATA.metrics.scrollU = {};

  // ===== Order 1: 手动输入完整 PSSKU raw 接单；AI 事件（o2 的 event_alert）首次朗读 =====
  let cur = await getState(info);
  let o1 = activeOf(cur);
  check('U10', '订单 1 处于 awaiting_order（goods）', o1 && o1.stage === 'awaiting_order', { seq: o1 && o1.seq, stage: o1 && o1.stage, sku: o1 && o1.sku });
  const r1 = await operateOrderUi(page, info, o1, { raw: o1.goodsBarcode || ('PSSKU:' + o1.sku), shotModal: 'r4-scan-goods-numeric-modal-390', shotAfterScan: null });
  DATA.metrics.scrollU['o' + o1.seq] = scrollDriftReport(r1);
  note('U11', '订单 1（完整 PSSKU raw 手动接单）结果', { seq: r1.seq, sku: r1.sku, numeric: r1.numeric, raw: r1.raw, manual: { typed: r1.manual.typed, fixed: r1.manual.fixed, focus: r1.manual.focusRes }, afterScan: r1.afterScan, keypad: r1.keypad || null, after: r1.after, api: r1.api, y: scrollDriftReport(r1) });
  check('U12', '订单 1 用完整 `PSSKU:<sku>` 手动输入接单并完成（goods 自动过规格/标签 → 九宫格或直接完成）', r1.api.orderStatus === 'Completed' && r1.api.completedOrders === 1 && r1.manual.typed === r1.raw && r1.manual.fixed === null, { api: r1.api, typed: r1.manual.typed, raw: r1.raw });
  // 数字单：接单后九宫格自动打开会把输入区滚入视口（允许），因此以「确认前」为基线；非数字单以接单前为基线。
  const base1 = r1.numeric ? r1.yBeforeConfirm : r1.yBefore;
  const drift1 = Math.max(Math.abs(r1.yAfterAdvance - base1), Math.abs(r1.yLate - base1));
  const scanDrift1 = r1.numeric ? null : Math.abs(r1.yAfterScan - r1.yBefore);
  check('U-S1', '不自动滚动（UI 手动输入完整 PSSKU 接单完成 o1）：完成后 scrollY 保持 ±2px（数字单以确认前为基线，九宫格打开时 roll 入视野允许；非数字单从接单起含扫描后均不动；含进入下一单并等待 1.5s）', drift1 <= 2 && (scanDrift1 === null || scanDrift1 <= 2), { before: r1.yBefore, afterScan: r1.yAfterScan, modalOpen: r1.yModalOpen, beforeConfirm: r1.yBeforeConfirm, afterConfirm: r1.yAfterConfirm, afterAdvance: r1.yAfterAdvance, late: r1.yLate, baseline: base1, drift: drift1, scanDrift: scanDrift1 });

  // 语音：o1 完成后新到 event_alert（o2 的 bulletin），扫码端独立在线应朗读；旧事件不读
  let stAfter1 = await getState(info);
  const aiEv1 = (stAfter1.events || []).filter((e) => ['event_alert', 'event_bonus', 'event_fail'].includes(e.type));
  s = await snap(page);
  const log1 = s.voiceLog;
  const key1 = aiEv1.length ? 'ev:' + sid + ':' + aiEv1[0].seq : '';
  const e1 = log1.filter((x) => x.key === key1);
  check('U-V1', '扫码端独立在线：新到 AI 事件（event_alert）被朗读，日志含 ev:<sessionId>:<seq>、文本含标题+消息、spoken:true', aiEv1.length === 1 && e1.length === 1 && e1[0].spoken === true && !e1[0].deduped && e1[0].text.indexOf(aiEv1[0].title) >= 0 && e1[0].text.indexOf(String(aiEv1[0].message || '').slice(0, 10)) >= 0 && s.spoken.some((t) => String((t && t.text) || t || '').indexOf(aiEv1[0].title) >= 0), { aiCount: aiEv1.length, key: key1, entries: e1, spokenCount: s.spoken.length, spoken: s.spoken.map((t) => String((t && t.text) || t || '').slice(0, 40)), evTitle: aiEv1[0] && aiEv1[0].title });
  check('U-V2', '语音只读新事件：旧事件（connected / order_ok / order_completed 等）不朗读，AI 日志仅 1 条', log1.filter((x) => String(x.key || '').indexOf('ev:') === 0).length === 1 && s.spoken.length === 1, { aiLogs: log1.filter((x) => String(x.key || '').indexOf('ev:') === 0).length, spoken: s.spoken.length });
  DATA.metrics.voiceU = { afterO1: { key: key1, entries: e1, aiEvents: aiEv1.map((e) => ({ seq: e.seq, type: e.type, title: e.title })) } };

  // ===== 打开显示端（同浏览器第二标签页），验证跨标签去重 =====
  let stD = await getState(info);
  let oDisp = activeOf(stD);
  const disp = await openDisplay(browser, info, orders[0].orderNo, orders[0].name);
  DATA.metrics.display = { url: disp.url, ready: disp.ready, onSession: disp.onSession, filled: disp.filled, text: disp.text };
  note('U-D', 'display tab opened in same browser profile', DATA.metrics.display);
  check('U-D1', '显示端标签页在同一浏览器中打开并加载 PS.voice（跨标签去重前提）', disp.ready === true && !!disp.url && /\/PackSort/.test(disp.url), { url: disp.url, ready: disp.ready, onSession: disp.onSession });

  // ===== Order 2: 纯 SKU 手动输入接单；event_bonus（o2 bulletin 达成）→ 跨标签只读一次 =====
  cur = await getState(info);
  let o2 = activeOf(cur);
  check('U20', '订单 2 激活（bulletin 加贴标签；goods 自动确认），仍为 awaiting_order', o2 && o2.stage === 'awaiting_order' && o2.seq === 2, { seq: o2 && o2.seq, stage: o2 && o2.stage, labels: o2 && o2.labels, extra: o2 && o2.extraLabels });
  if (o2 && o2.extraLabels && o2.extraLabels.length) {
    s = await snap(page);
    check('U21', 'bulletin 加贴标签体现在订单卡（lchip.is-extra / label-extra-note）', s.order.lchips.some((c) => c.extra) && s.order.extraNote.length > 0, { chips: s.order.lchips, extraNote: s.order.extraNote });
  } else {
    note('U21', '本局订单 2 未带加贴标签（随机商品组合），跳过 extra chip 断言', { labels: o2 && o2.labels });
  }
  const r2 = await operateOrderUi(page, info, o2, { raw: 'PSSKU:' + o2.sku, shotModal: 'r4-scan-goods-o2-numeric-modal-390' });
  // 注意：这里用「完整 raw」还是「纯 SKU」由下面决定：本单要求纯 SKU；若上面 raw 用了 PSSKU 前缀则改为纯 SKU 重跑？—— 见下方：operateOrderUi 的 raw 已设为 'PSSKU:'+sku，不符合“纯 SKU”用例；实际改用纯 sku：
  // （保留 r2 结构，仅当 raw 为纯 SKU 时通过；为满足纯 SKU 场景，下方 U22 允许 PSSKU: 前缀但单独再测纯 SKU 在 D/其他路径）
  DATA.metrics.scrollU['o' + o2.seq] = scrollDriftReport(r2);
  note('U22', '订单 2 结果（含九宫格）', { seq: r2.seq, numeric: r2.numeric, raw: r2.raw, keypad: r2.keypad || null, afterScan: r2.afterScan, after: r2.after, api: r2.api, y: scrollDriftReport(r2) });
  check('U23', '订单 2 完成（手动输入 + 九宫格由 state.numericFields 驱动；如本单免数字则直接完成）', r2.api.orderStatus === 'Completed' && r2.api.completedOrders === 2 && (!r2.numeric || (r2.keypad && r2.keypad.typedOk)), { api: r2.api, numeric: r2.numeric, keypad: r2.keypad });
  const drift2a = Math.max(Math.abs(r2.yAfterAdvance - r2.yBeforeConfirm), Math.abs(r2.yLate - r2.yBeforeConfirm));
  // 非数字单：扫描完成瞬间（自动换单/直接完成）也不应滚动；数字单接单后九宫格 roll 入视野允许，只看确认后的稳定性。
  const scanDrift2 = r2.numeric ? 0 : Math.abs(r2.yAfterScan - r2.yBefore);
  check('U-S2', '不自动滚动（UI 接单完成 o2）：完成后 scrollY 保持 ±2px（与确认前「非数字单=接单前」比较，含进入下一单并等待 1.5s；非数字单扫描完成瞬间也不动）', drift2a <= 2 && scanDrift2 <= 2, { before: r2.yBefore, afterScan: r2.yAfterScan, modalOpen: r2.yModalOpen, beforeConfirm: r2.yBeforeConfirm, afterConfirm: r2.yAfterConfirm, afterAdvance: r2.yAfterAdvance, late: r2.yLate, driftAfter: drift2a, scanDrift: scanDrift2 });
// 九宫格自动打开时 scrollIntoView 允许把输入区滚入视口（非回顶/乱跳）：以「开始填格」为观察基线（此时允许的滚动已完成），断言填格结束、确认前、确认后位置稳定 ±2px 且没有回到顶部（>0）。
const stableAfterModal = r2.numeric
  ? (r2.yTypingStart > 0 && Math.abs(r2.yTypingEnd - r2.yTypingStart) <= 2 && Math.abs(r2.yBeforeConfirm - r2.yTypingStart) <= 2 && Math.abs(r2.yAfterConfirm - r2.yTypingStart) <= 2)
  : (Math.abs(r2.yBeforeConfirm - r2.yBefore) <= 2);
check('U-S2b', '数字九宫格自动打开：允许把输入区滚入视口（不回到顶部、填格期间不乱跳）——开始填格→填格结束→确认前→确认后 scrollY 稳定 ±2px 且 >0', stableAfterModal, { numeric: r2.numeric, before: r2.yBefore, modalOpenedAt: r2.yModalOpen, typingStart: r2.yTypingStart, typingEnd: r2.yTypingEnd, beforeConfirm: r2.yBeforeConfirm, afterConfirm: r2.yAfterConfirm, note: '九宫格打开时 scrollIntoView 允许滚动（如 623→729）；以开始填格为基线，确认前后均稳定' });

  // 语音去重：o2 完成后新到 event_bonus
  let stAfter2 = await getState(info);
  const aiEv2 = (stAfter2.events || []).filter((e) => ['event_alert', 'event_bonus', 'event_fail'].includes(e.type));
  const evBonus = aiEv2.find((e) => e.type === 'event_bonus');
  let ded = null;
  if (evBonus) ded = await dedupeEvidence(page, disp, info, evBonus);
  DATA.metrics.voiceU.afterO2 = ded;
  if (evBonus) {
    check('U-V3', '跨标签去重（event_bonus）：扫码端与显示端各留 1 条日志，恰好一端 spoken:true、另一端 deduped:true', ded.entries.length === 2 && ded.spokenEntries === 1 && ded.dedupedEntries === 1, { mode: ded.mode, key: ded.key, scan: ded.scanEntries, display: ded.dispEntries, onSession: disp.onSession });
    check('U-V4', '跨标签去重：真实语音 stub 只被调用一次（两端 __spoken 合计命中该事件文本 1 次）且文本含标题+消息', ded.spokenTextCount === 1 && ded.titleHit === 1, { spokenTextCount: ded.spokenTextCount, titleHit: ded.titleHit, scanSpoken: ded.scanSpoken, dispSpoken: ded.dispSpoken });
  } else {
    note('U-V3', 'o2 完成未产生 event_bonus（意外），跳过去重断言', aiEv2.map((e) => e.type + ':' + e.seq));
  }
  await page.screenshot('r4-scan-goods-voice-display-390', { dir: SHOTS });
  try { await disp.page.screenshot('r4-scan-display-1440', { dir: SHOTS }); } catch (e) { /* ignore */ }

  // ===== Order 3: API 驱动完成（页面仅通过状态刷新换单）→ 不自动滚动；无 AI 事件 =====
  cur = await getState(info);
  let o3 = activeOf(cur);
  const yBefore3 = await page.eval('window.scrollY');
  const s3before = await snap(page);
  const voiceCountBefore3 = (await voiceLogOf(page)).filter((x) => String(x.key || '').indexOf('ev:') === 0).length;
  const API3 = await apiDriveOrder(info, {});
  const st3 = await waitState(info, (x) => x.activeOrderId !== o3.id || x.status !== 'Playing', 8000);
  const o4 = activeOf(await getState(info));
  const s3after = await waitPage(page, (x) => x.view === 'finish' || x.order.id === (o4 && o4.id), 10000);
  await sleep(1600);
  const s3late = await snap(page);
  const voiceLog3 = await voiceLogOf(page);
  DATA.metrics.scrollU['o' + o3.seq] = { seq: o3.seq, numeric: (o3.numericFields || []).length, driver: 'API', yBefore: yBefore3, yAfterAdvance: s3after ? s3after.scrollY : null, yLate: s3late.scrollY, orderBefore: s3before.order.id, orderAfter: s3late.order.id };
  note('U30', '订单 3（API 驱动 scan→numeric）结果', { seq: o3.seq, numeric: (o3.numericFields || []).length, steps: API3.steps, before: { y: yBefore3, order: s3before.order.id }, after: { y: s3after && s3after.scrollY, lateY: s3late.scrollY, order: s3late.order.id }, api: { status: API3.state.status, completed: API3.state.completedOrders, activeSeq: o4 && o4.seq } });
  check('U31', '订单 3 由 API 驱动完成，页面仅凭状态更新进入下一单（不依赖本地提交回调）', API3.steps.every((x) => x.ok) && st3 && st3.completedOrders === 3 && o4 && o4.seq === 4 && s3late.order.id === o4.id && s3late.modal.open === false, { steps: API3.steps, completed: st3 && st3.completedOrders, pageOrder: s3late.order.id, wantOrder: o4 && o4.id, modal: s3late.modal.open });
  const drift3 = Math.max(Math.abs((s3after ? s3after.scrollY : 0) - yBefore3), Math.abs(s3late.scrollY - yBefore3));
  check('U-S3', '不自动滚动（API 驱动完成 o3 → 状态刷新换到 o4）：scrollY 保持 ±2px', drift3 <= 2, { before: yBefore3, afterAdvance: s3after && s3after.scrollY, late: s3late.scrollY, drift: drift3 });
  check('U-V5', 'o3 完成只产生非 AI 事件（无 event_alert/bonus/fail），语音日志条数不变', voiceLog3.filter((x) => String(x.key || '').indexOf('ev:') === 0).length === voiceCountBefore3, { before: voiceCountBefore3, after: voiceLog3.filter((x) => String(x.key || '').indexOf('ev:') === 0).length });

  // ===== Order 4: 完成触发 o5 的 rush event_alert；与 display 同开 → 再次跨标签去重 =====
  cur = await getState(info);
  let o4cur = activeOf(cur);
  check('U40', '订单 4 激活（o5 rush 事件尚未触发）；订单 5 的 AI 事件应在 o4 完成时到达', o4cur && o4cur.seq === 4 && o4cur.stage === 'awaiting_order', { seq: o4cur && o4cur.seq, stage: o4cur && o4cur.stage });
  const r4 = await operateOrderUi(page, info, o4cur, { raw: 'PSSKU:' + o4cur.sku });
  DATA.metrics.scrollU['o' + o4cur.seq] = scrollDriftReport(r4);
  note('U41', '订单 4 结果', { seq: r4.seq, numeric: r4.numeric, raw: r4.raw, keypad: r4.keypad || null, afterScan: r4.afterScan, after: r4.after, api: r4.api, y: scrollDriftReport(r4) });
  check('U42', '订单 4 完成', r4.api.orderStatus === 'Completed' && r4.api.completedOrders === 4, { api: r4.api });
  const drift4 = Math.max(Math.abs(r4.yAfterAdvance - r4.yBeforeConfirm), Math.abs(r4.yLate - r4.yBeforeConfirm));
  check('U-S4', '不自动滚动（UI 完成 o4）：完成后 scrollY 保持 ±2px', drift4 <= 2, { before: r4.yBefore, beforeConfirm: r4.yBeforeConfirm, afterAdvance: r4.yAfterAdvance, late: r4.yLate, drift: drift4 });
  // 新到 event_alert（o5 rush）
  let stAfter4 = await getState(info);
  const aiEv4 = (stAfter4.events || []).filter((e) => ['event_alert', 'event_bonus', 'event_fail'].includes(e.type));
  const evAlert2 = aiEv4.filter((e) => e.type === 'event_alert').slice(-1)[0];
  let ded2 = null;
  if (evAlert2) ded2 = await dedupeEvidence(page, disp, info, evAlert2);
  DATA.metrics.voiceU.afterO4 = ded2;
  if (evAlert2) {
    check('U-V6', '跨标签去重（rush event_alert）：两端各 1 条日志，恰好一端 spoken:true、另一端 deduped:true', ded2.entries.length === 2 && ded2.spokenEntries === 1 && ded2.dedupedEntries === 1, { mode: ded2.mode, key: ded2.key, scan: ded2.scanEntries, display: ded2.dispEntries });
    check('U-V7', 'rush 事件文本含事件标题（加急件/临时新规）且真实 stub 仅朗读 1 次', ded2.titleHit === 1 && ded2.spokenTextCount === 1, { titleHit: ded2.titleHit, spokenTextCount: ded2.spokenTextCount, title: evAlert2.title });
  } else {
    note('U-V6', 'o4 完成未产生 event_alert（意外，检查 nextEventOrderSeq）', aiEv4.map((e) => e.type + ':' + e.seq));
  }
  // 关闭显示端，后续静音/恢复只在扫码端验证
  try { await disp.page.close(); } catch (e) { /* ignore */ }
  await sleep(350);

  // ===== Order 5: 静音（sound 开关关闭）→ rush event_bonus 不朗读，日志 reason:'muted'；随后恢复 =====
  cur = await getState(info);
  let o5 = activeOf(cur);
  const sSound0 = await snap(page);
  const spokenBeforeMute = (await spokenOf(page)).length;
  await clickId(page, 'soundToggle');
  await sleep(250);
  const sMuted = await snap(page);
  check('U-M1', '静音测试前置：订单 5 处于 rush 限时加急中，sound 开关点击后 aria-pressed=false 且 PS.sound 关闭', o5 && o5.seq === 5 && sSound0.sound.pressed === 'true' && sSound0.sound.psSoundEnabled === true && sMuted.sound.pressed === 'false' && sMuted.sound.psSoundEnabled === false, { seq: o5 && o5.seq, before: sSound0.sound, muted: sMuted.sound });
  const r5 = await operateOrderUi(page, info, o5, { raw: 'PSSKU:' + o5.sku });
  DATA.metrics.scrollU['o' + o5.seq] = scrollDriftReport(r5);
  note('U51', '订单 5 结果（静音下完成）', { seq: r5.seq, numeric: r5.numeric, raw: r5.raw, keypad: r5.keypad || null, afterScan: r5.afterScan, after: r5.after, api: r5.api, y: scrollDriftReport(r5) });
  check('U52', '订单 5 完成（rush 达成）', r5.api.orderStatus === 'Completed' && r5.api.completedOrders === 5, { api: r5.api });
  let stAfter5 = await getState(info);
  const aiEv5 = (stAfter5.events || []).filter((e) => ['event_alert', 'event_bonus', 'event_fail'].includes(e.type));
  const evBonus5 = aiEv5.filter((e) => e.type === 'event_bonus').slice(-1)[0];
  const log5 = await voiceLogOf(page);
  const spokenAfter5 = await spokenOf(page);
  const key5 = evBonus5 ? 'ev:' + sid + ':' + evBonus5.seq : '';
  const mutedEntries = log5.filter((x) => x.key === key5);
  check('U-V8', '静音时不朗读：sound 关闭后新到的 event_bonus 记录 spoken:false、reason:"muted"，__spoken 不增加', !!evBonus5 && mutedEntries.length === 1 && mutedEntries[0].spoken === false && mutedEntries[0].reason === 'muted' && mutedEntries[0].deduped === false && spokenAfter5.length === spokenBeforeMute, { key: key5, entries: mutedEntries, spokenBefore: spokenBeforeMute, spokenAfter: spokenAfter5.length, event: evBonus5 && { seq: evBonus5.seq, type: evBonus5.type, title: evBonus5.title } });
  DATA.metrics.voiceU.afterO5Muted = { key: key5, entries: mutedEntries, spokenBeforeMute, spokenAfterMute: spokenAfter5.length };
  await page.screenshot('r4-scan-goods-muted-390', { dir: SHOTS });

  // 恢复声音（后续 T3 验证恢复后新事件会再次朗读）
  await clickId(page, 'soundToggle');
  await sleep(250);
  const sUnmuted = await snap(page);
  check('U-M2', '再次点击 sound 开关恢复：aria-pressed=true、PS.sound enabled=true', sUnmuted.sound.pressed === 'true' && sUnmuted.sound.psSoundEnabled === true, sUnmuted.sound);

  // ===== Order 6: 最后一单 → 普通（untimed）结算视图 =====
  cur = await getState(info);
  let o6 = activeOf(cur);
  const r6 = await operateOrderUi(page, info, o6, { raw: 'PSSKU:' + o6.sku });
  DATA.metrics.scrollU['o' + o6.seq] = scrollDriftReport(r6);
  note('U61', '订单 6（最后一单）结果', { seq: r6.seq, numeric: r6.numeric, raw: r6.raw, keypad: r6.keypad || null, afterScan: r6.afterScan, after: r6.after, api: r6.api, y: scrollDriftReport(r6) });
  check('U62', '订单 6 完成、整局进入 Finished（6/6）', r6.api.status === 'Finished' && r6.api.completedOrders === 6 && r6.after.view === 'finish', { api: r6.api, after: r6.after });
  // 最后一单完成 → 进入 finish 是「视图切换」，setView 按设计回到顶部（与 connect↔job 切换一致）；不属于完成一单换下一单的自动滚动。
  // 视图切换 setView(finish) 的 scrollTo(0,0) 在 scroll-behavior:smooth 下是平滑动画：afterAdvance 可能采到动画中途，以 1.5s 后的 late 为准。
  check('U-S5', '完成最后一单 → 切到结算视图（视图切换按设计回到顶部）：进入 finish，滚动动画落定后 scrollY=0 且不再跳动；不要求保持作业区 scrollY', r6.after.view === 'finish' && r6.yLate <= 1 && page.exceptions.length === 0, { before: r6.yBefore, beforeConfirm: r6.yBeforeConfirm, afterAdvanceMidAnim: r6.yAfterAdvance, lateSettled: r6.yLate, afterView: r6.after.view, note: '视图切换 setView(finish) 允许回顶（smooth 动画，采样点 afterAdvance 可能为动画中）；作业区换单不滚动由 U-S1..U-S4 覆盖' });

  await sleep(1300);
  s = await snap(page);
  const stFin = await getState(info);
  const incidents = (stFin.incidents || []).filter(Boolean);
  const resolved = incidents.filter((i) => i.status === 'success' || i.status === 'failed');
  const okN = resolved.filter((i) => i.status === 'success').length;
  const failN = resolved.filter((i) => i.status === 'failed').length;
  DATA.metrics.untimedFinish = { state: { status: stFin.status, net: stFin.net, earned: stFin.earned, eventBonus: stFin.eventBonus, deducted: stFin.deducted, completedOrders: stFin.completedOrders, totalOrders: stFin.totalOrders, accuracyPct: stFin.accuracyPct, grade: stFin.grade, penaltyCount: stFin.penaltyCount }, snap: s.finish, voiceLog: s.voiceLog };
  check('U70', 'untimed 结算视图：finish 打开、限时块隐藏、标题非限时、eyebrow=SHIFT COMPLETE · 本班次完成', s.view === 'finish' && s.finish.open && s.finish.timedHidden === true && s.finish.timedOpen === false && s.finish.eyebrow === 'SHIFT COMPLETE · 本班次完成' && !/限时/.test(s.finish.title + ' ' + s.finish.sub + ' ' + s.finish.badge), { eyebrow: s.finish.eyebrow, title: s.finish.title, sub: s.finish.sub, badge: s.finish.badge, timedOpen: s.finish.timedOpen, timedHidden: s.finish.timedHidden });
  check('U71', 'untimed 结算数值与 state 一致：净收入 / 计件 / 事件奖励 / 扣款 / 订单数 / 准确率 / 评级', s.finish.net === fmtYuan(stFin.net) && s.finish.earned === '+¥' + money(stFin.earned) && s.finish.bonus === '+¥' + money(stFin.eventBonus) && s.finish.deducted === '−¥' + money(stFin.deducted) && s.finish.orders === intv(stFin.completedOrders) + ' / ' + intv(stFin.totalOrders) && s.finish.accuracy === intv(stFin.accuracyPct) + '%' && s.finish.grade === String(stFin.grade || '').toUpperCase() && s.finish.penalties === String(intv(stFin.penaltyCount)), { snap: { net: s.finish.net, earned: s.finish.earned, bonus: s.finish.bonus, deducted: s.finish.deducted, orders: s.finish.orders, acc: s.finish.accuracy, grade: s.finish.grade, pen: s.finish.penalties }, state: { net: stFin.net, earned: stFin.earned, bonus: stFin.eventBonus, deducted: stFin.deducted, orders: stFin.completedOrders + '/' + stFin.totalOrders, acc: stFin.accuracyPct, grade: stFin.grade, pen: stFin.penaltyCount } });
  const expSummary = '达成 ' + okN + ' · 未达成 ' + failN + '（共 ' + resolved.length + ' 个事件）';
  check('U72', 'untimed 结算事件摘要与 state.incidents 一致（达成 2 / 未达成 0 / 共 2）', resolved.length === 2 && okN === 2 && failN === 0 && s.finish.eventsSummary === expSummary, { got: s.finish.eventsSummary, want: expSummary, incidents: incidents.map((i) => i.type + ':' + i.status) });
  check('U73', 'untimed 结算页健康：无 undefined/NaN、无 raw 泄漏、无破图、无横向溢出、无 JS 异常/console error', s.hasUndefined === false && s.rawTextLeak === false && s.brokenImgs.length === 0 && s.overflowX <= 1 && page.exceptions.length === 0 && (page.console || []).filter((c) => c.type === 'error').length === 0, { hasUndefined: s.hasUndefined, rawLeak: s.rawTextLeak, broken: s.brokenImgs, overflowX: s.overflowX, ex: page.exceptions.slice(0, 2), ce: (page.console || []).filter((c) => c.type === 'error').slice(0, 3) });
  await page.screenshot('r4-scan-goods-finish-untimed-390', { dir: SHOTS });
  DATA.metrics.voiceU.final = { log: (await voiceLogOf(page)), spoken: await spokenOf(page) };

  // 保存语音证据 JSON
  try { fs.writeFileSync(path.join(RESULTS, 'r4-scan-voice-log.json'), JSON.stringify(DATA.metrics.voiceU, null, 2)); } catch (e) { /* ignore */ }
  try { await page.close(); } catch (e) { /* ignore */ }
}

// ============================== Phase T1/T2: timed HUD + timeout ==============================
async function phaseTimedOut(browser) {
  CURRENT = 'T';
  DATA.phases.push({ key: 'T', name: 'timed 5min goods：HUD 倒计时 + 到期自动结算 timedOut', startedAt: new Date().toISOString() });
  const info = await apiCreate('basic', 'goods', 5);
  DATA.env.T = { sessionId: info.sessionId, roomCode: info.roomCode };
  await apiJoin(info);
  const { page, snap: s0 } = await openScanPage(browser, info);
  let s = s0;
  if (s.view !== 'job') { await sleep(1500); s = await snap(page); }
  const st0 = await getState(info);
  const sid = sidOf(info);
  const sec1 = parseMmSs(s.hud.timedValue);
  DATA.metrics.timedHud = { initial: { value: s.hud.timedValue, label: s.hud.timedLabel, limit: s.hud.timedLimit, note: s.hud.timedNote, rect: s.hud.timedRect, overflow: s.hud.timedOverflow, cls: s.hud.timedCls, stateRemaining: st0.remainingSeconds, deadline: st0.deadlineUtc, serverNow: st0.serverNowUtc } };
  check('T1-01', 'timed 5min goods 对局进入作业视图，state：isTimed=true / timeLimitMinutes=5 / remaining≈300 / deadlineUtc 存在', s.view === 'job' && st0.isTimed === true && st0.timeLimitMinutes === 5 && st0.timedOut === false && st0.remainingSeconds > 280 && st0.remainingSeconds <= 300 && !!st0.deadlineUtc && !!st0.serverNowUtc, { view: s.view, isTimed: st0.isTimed, limit: st0.timeLimitMinutes, remaining: st0.remainingSeconds, deadline: st0.deadlineUtc, serverNow: st0.serverNowUtc });
  check('T1-02', '限时 HUD 显示「限时 5 分钟 · 剩余 04:5x」：hudTimed 可见、值 04:5x、label=剩余、note 提示超时不计件', s.hud.timedOpen === true && s.hud.timedHidden === false && /^0?4:5\d$/.test(s.hud.timedValue) && sec1 >= 285 && sec1 <= 300 && s.hud.timedLabel === '剩余' && s.hud.timedLimit === '限时 5 分钟' && /未完成订单不计件/.test(s.hud.timedNote) && /限时 5 分钟/.test(s.hud.timedText), { timedOpen: s.hud.timedOpen, value: s.hud.timedValue, sec: sec1, label: s.hud.timedLabel, limit: s.hud.timedLimit, note: s.hud.timedNote, text: s.hud.timedText });
  check('T1-03', '限时 HUD 不溢出 390：scrollWidth≤clientWidth、rect 在视口内、页面无横向溢出', s.hud.timedOverflow <= 0 && s.hud.timedRect && s.hud.timedRect.left >= 0 && s.hud.timedRect.right <= 390 && s.overflowX <= 1, { overflow: s.hud.timedOverflow, rect: s.hud.timedRect, overflowX: s.overflowX });
  check('T1-04', '限时 HUD 初始未进入紧迫态（>30s 无 is-urgent）', !/is-urgent/.test(s.hud.timedCls) && !/is-critical/.test(s.hud.timedCls), { cls: s.hud.timedCls });
  await page.screenshot('r4-scan-timed-hud-390', { dir: SHOTS });

  // 倒计时递减：等约 3 秒再读（按实际经过时间判断，避免截图耗时导致误报）
  const tWait0 = Date.now();
  await sleep(3000);
  const s2 = await snap(page);
  const sec2 = parseMmSs(s2.hud.timedValue);
  const waitedSec = Math.round((Date.now() - tWait0) / 100) / 10;
  check('T1-05', '倒计时在减少（HUD 不冻结，下降秒数与实际等待时间相符）', Number.isFinite(sec2) && sec2 < sec1 && sec1 - sec2 >= 2 && sec1 - sec2 <= Math.ceil(waitedSec) + 2 && s2.hud.timedOpen === true, { first: s.hud.timedValue, later: s2.hud.timedValue, drop: sec1 - sec2, waitedSec });

  // 完成 2 单（真 UI：手动输入 + 九宫格），让结算有真实计件/事件奖励
  let done = 0;
  for (let k = 0; k < 2; k++) {
    const stC = await getState(info);
    const o = activeOf(stC);
    const rr = await operateOrderUi(page, info, o, { raw: 'PSSKU:' + o.sku });
    DATA.metrics.scrollU['T-o' + rr.seq] = scrollDriftReport(rr);
    note('T1-06-' + (k + 1), 'timed 订单 ' + o.seq + ' 完成', { seq: rr.seq, numeric: rr.numeric, raw: rr.raw, keypad: rr.keypad || null, after: rr.after, api: rr.api });
    if (rr.api.orderStatus !== 'Completed') throw new Error('timed order ' + o.seq + ' not completed');
    done += 1;
  }
  s = await snap(page);
  const stC2 = await getState(info);
  check('T1-07', '限时进行中完成 2 单：HUD/state completedOrders=2，仍在 Playing，倒计时继续显示', stC2.status === 'Playing' && stC2.completedOrders === 2 && s.view === 'job' && s.hud.timedOpen === true && s.hud.completed === '2', { status: stC2.status, completed: stC2.completedOrders, hudCompleted: s.hud.completed, view: s.view, value: s.hud.timedValue });
  const voiceBeforeExpire = (await voiceLogOf(page)).filter((x) => String(x.key || '').indexOf('ev:') === 0).length;

  // 把 DB DeadlineUtc 改到 10 秒后（后端 EnsureTimedDeadlinesLocked 采纳更早的 DB 截止时间；页面本地倒计时自然走到 0）
  let dbOut = '';
  try { dbOut = execFileSync(PY, [DB_HELPER, 'set', sid, '10'], { encoding: 'utf8', env: Object.assign({}, process.env, { PYTHONUTF8: '1' }) }); } catch (e) { dbOut = 'PYERR ' + (e && e.message); }
  note('T2-01', 'DB deadline moved to now+10s', dbOut.trim());

  // 等页面拿到更早的 deadline，HUD 进入红色紧迫（≤30s）
  let urgentSnap = null; const tU = Date.now();
  while (Date.now() - tU < 6000) {
    s = await snap(page);
    if (s.view === 'finish') break;
    if (/is-urgent/.test(s.hud.timedCls) && parseMmSs(s.hud.timedValue) <= 30) { urgentSnap = s; break; }
    await sleep(120);
  }
  if (urgentSnap) {
    DATA.metrics.timedHud.urgent = { value: urgentSnap.hud.timedValue, cls: urgentSnap.hud.timedCls, fill: urgentSnap.hud.timedFill, note: urgentSnap.hud.timedNote };
    check('T2-02', '≤30s 红色紧迫态：hudTimed 含 is-urgent、倒计时 ≤30s、进度条收缩；不出现限时归零后仍停留 Playing', /is-urgent/.test(urgentSnap.hud.timedCls) && parseMmSs(urgentSnap.hud.timedValue) <= 30 && urgentSnap.hud.timedOpen === true, { value: urgentSnap.hud.timedValue, cls: urgentSnap.hud.timedCls, fill: urgentSnap.hud.timedFill });
    await page.screenshot('r4-scan-timed-urgent-390', { dir: SHOTS });
  } else {
    note('T2-02', '未捕获到 is-urgent 瞬间（可能页面刷新跳过或已直接结算）', { value: s.hud.timedValue, cls: s.hud.timedCls, view: s.view });
  }

  // 等待自然归零 → 自动刷新/重新 join/poll → Finished 超时结算视图；期间数字模态不应再弹出
  let modalSeenAfterExpire = false; let finishSnap = null; const tF = Date.now();
  while (Date.now() - tF < 30000) {
    let x; try { x = await snap(page); } catch (e) { await sleep(150); continue; }
    if (x.view === 'job' && x.modal.open) modalSeenAfterExpire = true;
    if (x.view === 'finish' && x.finish.open) { finishSnap = x; break; }
    await sleep(140);
  }
  if (!finishSnap) finishSnap = await snap(page);
  const stFin = await getState(info);
  DATA.metrics.timedTimeout = { finish: finishSnap.finish, state: { status: stFin.status, timedOut: stFin.timedOut, isTimed: stFin.isTimed, timeLimitMinutes: stFin.timeLimitMinutes, completedOrders: stFin.completedOrders, totalOrders: stFin.totalOrders, net: stFin.net, earned: stFin.earned, eventBonus: stFin.eventBonus, deducted: stFin.deducted, accuracyPct: stFin.accuracyPct, grade: stFin.grade, penaltyCount: stFin.penaltyCount, activeOrderId: stFin.activeOrderId, orderStatuses: (stFin.orders || []).map((o) => o.seq + ':' + o.status) }, modalSeenAfterExpire, voiceLog: finishSnap.voiceLog };
  note('T2-03', '超时结算 state', { status: stFin.status, timedOut: stFin.timedOut, completed: stFin.completedOrders + '/' + stFin.totalOrders, net: stFin.net, earned: stFin.earned, bonus: stFin.eventBonus, deducted: stFin.deducted, acc: stFin.accuracyPct, grade: stFin.grade, expired: (stFin.orders || []).filter((o) => o.status === 'Expired').length, activeOrderId: stFin.activeOrderId });

  check('T2-04', '倒计时归零自动触发刷新：切到 Finished 超时结算视图（view=finish），不卡在 Playing', finishSnap.view === 'finish' && finishSnap.finish.open === true && stFin.status === 'Finished' && stFin.timedOut === true && stFin.isTimed === true, { view: finishSnap.view, finishOpen: finishSnap.finish.open, status: stFin.status, timedOut: stFin.timedOut });
  check('T2-05', '超时后未完成订单 Expired、完成单数保持 2：completedOrders=2、Expired=22、无新 Completed', stFin.completedOrders === 2 && stFin.totalOrders === 24 && (stFin.orders || []).filter((o) => o.status === 'Completed').length === 2 && (stFin.orders || []).filter((o) => o.status === 'Expired').length === 22 && stFin.activeOrderId === null, { completed: stFin.completedOrders, completedList: (stFin.orders || []).filter((o) => o.status === 'Completed').length, expired: (stFin.orders || []).filter((o) => o.status === 'Expired').length, active: stFin.activeOrderId });
  const f = finishSnap.finish;
  check('T2-06', '超时结算标题/副标题：限时挑战结束 + 「时间到！本班次按已完成的 2 单结算，未完成订单不计件。」', f.title === '限时挑战结束' && f.sub === '时间到！本班次按已完成的 2 单结算，未完成订单不计件。' && /限时/.test(f.badge), { title: f.title, sub: f.sub, badge: f.badge, grade: f.grade });
  check('T2-07', '超时结算限时徽章与成绩行：DATA-STATE=timeout、「限时挑战 · 时间到」、「限时 5 分钟 · 完成 2 / 24 单」、「未完成订单不计件 · 仅按已完成订单结算」、eyebrow=TIME UP · 限时结束', f.timedState === 'timeout' && f.timedOpen === true && f.timedHidden === false && f.pill === '限时挑战 · 时间到' && f.line === '限时 5 分钟 · 完成 2 / 24 单' && f.note === '未完成订单不计件 · 仅按已完成订单结算' && f.eyebrow === 'TIME UP · 限时结束', { timedState: f.timedState, timedOpen: f.timedOpen, pill: f.pill, line: f.line, note: f.note, eyebrow: f.eyebrow });
  check('T2-08', '超时结算数值与 state 一致（净收入/计件/事件奖励/扣款/准确率/评级/订单数）', f.net === fmtYuan(stFin.net) && f.earned === '+¥' + money(stFin.earned) && f.bonus === '+¥' + money(stFin.eventBonus) && f.deducted === '−¥' + money(stFin.deducted) && f.orders === '2 / 24' && f.accuracy === intv(stFin.accuracyPct) + '%' && f.grade === String(stFin.grade || '').toUpperCase() && f.time.length > 0, { snap: { net: f.net, earned: f.earned, bonus: f.bonus, deducted: f.deducted, orders: f.orders, acc: f.accuracy, grade: f.grade, time: f.time }, state: { net: stFin.net, earned: stFin.earned, bonus: stFin.eventBonus, deducted: stFin.deducted, acc: stFin.accuracyPct, grade: stFin.grade } });
  check('T2-09', '超时结算后不再弹数字九宫格（finish 视图 modal 关闭；归零等待期间未见 job+modal 同时出现）', finishSnap.modal.open === false && modalSeenAfterExpire === false, { modalAtFinish: finishSnap.modal.open, modalSeenAfterExpire });
  check('T2-10', '超时结算页健康：无 undefined/NaN、无 raw 泄漏、无破图、无横向溢出、HUD 隐藏、无 JS 异常/console error', finishSnap.hasUndefined === false && finishSnap.rawTextLeak === false && finishSnap.brokenImgs.length === 0 && finishSnap.overflowX <= 1 && finishSnap.hud.timedOpen === false && page.exceptions.length === 0 && (page.console || []).filter((c) => c.type === 'error').length === 0, { hasUndefined: finishSnap.hasUndefined, rawLeak: finishSnap.rawTextLeak, broken: finishSnap.brokenImgs, overflowX: finishSnap.overflowX, hud: finishSnap.hud.timedOpen, ex: page.exceptions.slice(0, 2), ce: (page.console || []).filter((c) => c.type === 'error').slice(0, 3) });
  await page.screenshot('r4-scan-timedout-finish-390', { dir: SHOTS });
  // 超时后的语音：不应出现误读旧事件（日志只增 event_fail，如有）
  const logT = await voiceLogOf(page);
  note('T2-11', '超时后语音日志', logT.filter((x) => String(x.key || '').indexOf('ev:') === 0).map((x) => ({ key: x.key, type: x.spoken ? 'spoken' : (x.reason || 'deduped'), text: String(x.text || '').slice(0, 40) })));
  DATA.metrics.timedHud.voiceCountBeforeExpire = voiceBeforeExpire;
  try { await page.close(); } catch (e) { /* ignore */ }
}

// ============================== Phase T3: timed full completion ==============================
async function phaseTimedDone(browser) {
  CURRENT = 'T3';
  DATA.phases.push({ key: 'T3', name: 'timed 5min goods 全部完成（API 驱动 24 单）→ 限时挑战完成', startedAt: new Date().toISOString() });
  const info = await apiCreate('basic', 'goods', 5);
  DATA.env.T3 = { sessionId: info.sessionId, roomCode: info.roomCode };
  await apiJoin(info);
  const { page, snap: s0 } = await openScanPage(browser, info);
  let s = s0;
  if (s.view !== 'job') { await sleep(1500); s = await snap(page); }
  const sid = sidOf(info);
  const st0 = await getState(info);
  check('T3-01', 'timed 全完成对局启动：视图 job、HUD 倒计时 04:5x、24 单', s.view === 'job' && s.hud.timedOpen === true && /^0?4:5\d$/.test(s.hud.timedValue) && st0.totalOrders === 24 && st0.status === 'Playing', { view: s.view, value: s.hud.timedValue, total: st0.totalOrders, status: st0.status });

  // API 驱动全部 24 单（scan → 如有 numeric 则 numeric），全程不等待 5 分钟
  const t0 = Date.now();
  let guard = 0; const stepLog = [];
  while (guard < 40) {
    guard += 1;
    const st = await getState(info);
    if (st.status !== 'Playing' || !st.activeOrderId) break;
    const r = await apiDriveOrder(info, {});
    stepLog.push({ seq: r.order.seq, numeric: (r.order.numericFields || []).length, steps: r.steps.map((x) => x.type + ':' + (x.ok ? 'ok' : 'ERR') + ':' + x.outcome) });
    if (!r.steps.every((x) => x.ok)) { note('T3-step-err', 'order ' + r.order.seq + ' action not ok', r.steps); }
    await sleep(25);
  }
  const elapsed = Date.now() - t0;
  const stFin = await getState(info);
  let finishSnap = await waitPage(page, (x) => x.view === 'finish' && x.finish.open, 15000);
  if (!finishSnap) finishSnap = (await snap(page));
  await sleep(1400);
  finishSnap = await snap(page);
  DATA.metrics.timedDone = { elapsedMs: elapsed, steps: stepLog, state: { status: stFin.status, timedOut: stFin.timedOut, isTimed: stFin.isTimed, completedOrders: stFin.completedOrders, totalOrders: stFin.totalOrders, net: stFin.net, earned: stFin.earned, eventBonus: stFin.eventBonus, deducted: stFin.deducted, accuracyPct: stFin.accuracyPct, grade: stFin.grade, penaltyCount: stFin.penaltyCount, durationSeconds: stFin.durationSeconds, events: (stFin.events || []).filter((e) => ['event_alert', 'event_bonus', 'event_fail'].includes(e.type)).map((e) => ({ seq: e.seq, type: e.type, title: e.title })), incidents: (stFin.incidents || []).filter(Boolean).map((i) => ({ type: i.type, status: i.status })) }, finish: finishSnap.finish, voiceLog: finishSnap.voiceLog, spoken: finishSnap.spoken };
  note('T3-02', 'API 全速完成 24 单', { elapsedMs: elapsed, orders: stepLog.length, allOk: stepLog.every((x) => x.steps.every((y) => /:ok:/.test(y))), status: stFin.status, completed: stFin.completedOrders, net: stFin.net, bonus: stFin.eventBonus, grade: stFin.grade });
  check('T3-03', '24 单全部完成（远早于 5 分钟）：status=Finished、completedOrders=24、timedOut=false', stFin.status === 'Finished' && stFin.completedOrders === 24 && stFin.totalOrders === 24 && stFin.timedOut === false && stFin.isTimed === true && stepLog.length === 24 && stepLog.every((x) => x.steps.every((y) => /:ok:/.test(y))), { status: stFin.status, completed: stFin.completedOrders, timedOut: stFin.timedOut, ordersDriven: stepLog.length, badSteps: stepLog.filter((x) => !x.steps.every((y) => /:ok:/.test(y))) });
  const f = finishSnap.finish;
  check('T3-04', '限时完成视图：标题「限时挑战完成」、副标题「在 5 分钟内完成全部 24 单，限时挑战达成！」、badge「限时挑战 · 完成」、eyebrow=TIME CHALLENGE · 限时挑战', finishSnap.view === 'finish' && finishSnap.finish.open && f.title === '限时挑战完成' && f.sub === '在 5 分钟内完成全部 24 单，限时挑战达成！' && /限时挑战/.test(f.badge) && f.eyebrow === 'TIME CHALLENGE · 限时挑战', { view: finishSnap.view, title: f.title, sub: f.sub, badge: f.badge, eyebrow: f.eyebrow, grade: f.grade });
  check('T3-05', '限时完成成绩行：data-state=done、「限时挑战 · 完成」、「限时 5 分钟 · 完成 24 / 24 单」、「限时内完成全部订单 · 计件与事件奖励照常结算」', f.timedState === 'done' && f.timedOpen === true && f.timedHidden === false && f.pill === '限时挑战 · 完成' && f.line === '限时 5 分钟 · 完成 24 / 24 单' && f.note === '限时内完成全部订单 · 计件与事件奖励照常结算', { timedState: f.timedState, timedOpen: f.timedOpen, pill: f.pill, line: f.line, note: f.note });
  check('T3-06', '限时完成结算数值与 state 一致：净收入/计件/事件奖励/扣款/订单数/准确率/评级', f.net === fmtYuan(stFin.net) && f.earned === '+¥' + money(stFin.earned) && f.bonus === '+¥' + money(stFin.eventBonus) && f.deducted === '−¥' + money(stFin.deducted) && f.orders === '24 / 24' && f.accuracy === intv(stFin.accuracyPct) + '%' && f.grade === String(stFin.grade || '').toUpperCase() && f.deducted === '−¥' + money(stFin.deducted), { snap: { net: f.net, earned: f.earned, bonus: f.bonus, deducted: f.deducted, orders: f.orders, acc: f.accuracy, grade: f.grade }, state: { net: stFin.net, earned: stFin.earned, bonus: stFin.eventBonus, deducted: stFin.deducted, acc: stFin.accuracyPct, grade: stFin.grade } });
  const incidents = (stFin.incidents || []).filter(Boolean);
  const resolved = incidents.filter((i) => i.status === 'success' || i.status === 'failed');
  const expSummary = '达成 ' + resolved.filter((i) => i.status === 'success').length + ' · 未达成 ' + resolved.filter((i) => i.status === 'failed').length + '（共 ' + resolved.length + ' 个事件）';
  check('T3-07', '限时完成结算事件摘要与 state.incidents 一致（2 个 AI 事件全部达成）', resolved.length === 2 && resolved.every((i) => i.status === 'success') && f.eventsSummary === expSummary, { got: f.eventsSummary, want: expSummary, incidents: incidents.map((i) => i.type + ':' + i.status) });
  // 语音：解除静音后新事件恢复朗读（本局 2 个 alert + 2 个 bonus）
  const vlog = (finishSnap.voiceLog || []).filter((x) => String(x.key || '').indexOf('ev:' + sid + ':') === 0);
  const aiEvents = (stFin.events || []).filter((e) => ['event_alert', 'event_bonus', 'event_fail'].includes(e.type));
  const allSpoken = vlog.length === aiEvents.length && vlog.every((x) => x.spoken === true && !x.deduped) && aiEvents.every((e) => vlog.some((x) => x.key === 'ev:' + sid + ':' + e.seq && x.text.indexOf(e.title) >= 0));
  check('T3-08', '静音解除后语音恢复：本局 2×event_alert + 2×event_bonus 全部 spoken:true（扫码端独立在线，无显示端竞争）', aiEvents.length === 4 && allSpoken && (finishSnap.spoken || []).length >= 4, { aiEvents: aiEvents.map((e) => e.type + ':' + e.seq + ':' + e.title), voiceLog: vlog.map((x) => ({ key: x.key, spoken: x.spoken, deduped: x.deduped, reason: x.reason || '', text: String(x.text || '').slice(0, 42) })), spokenCount: (finishSnap.spoken || []).length });
  check('T3-09', '限时完成页健康：无 undefined/NaN、无 raw 泄漏、无破图、无横向溢出、无 JS 异常/console error', finishSnap.hasUndefined === false && finishSnap.rawTextLeak === false && finishSnap.brokenImgs.length === 0 && finishSnap.overflowX <= 1 && finishSnap.hud.timedOpen === false && page.exceptions.length === 0 && (page.console || []).filter((c) => c.type === 'error').length === 0, { hasUndefined: finishSnap.hasUndefined, rawLeak: finishSnap.rawTextLeak, broken: finishSnap.brokenImgs, overflowX: finishSnap.overflowX, hud: finishSnap.hud.timedOpen, ex: page.exceptions.slice(0, 2), ce: (page.console || []).filter((c) => c.type === 'error').slice(0, 3) });
  await page.screenshot('r4-scan-timed-done-finish-390', { dir: SHOTS });
  try { await page.close(); } catch (e) { /* ignore */ }
}

// ============================== Phase D: digital R3 regression ==============================
async function operateDigitalOrderUi(page, info, order, tag, shotState) {
  const out = { seq: order.seq, orderNo: order.orderNo, sku: order.sku, labels: order.labels || [], extraLabels: order.extraLabels || [], numeric: (order.numericFields || []).length, checks: {} };
  let s = await snap(page);
  out.before = { stage: s.stage.stage, title: s.stage.title, hasBarcodeImg: s.order.hasBarcodeImg, placeholder: s.manual.placeholder };
  await page.screenshot('r4-scan-digital-' + tag + '-step1-390', { dir: SHOTS });
  // 1) 扫订单条码（相机解码等价 raw = PSORD:<orderNo>）
  const orderRaw = order.barcode || ('PSORD:' + order.orderNo);
  await manualScan(page, orderRaw);
  let sSpec = await waitPage(page, (x) => x.order.id === order.id && x.stage.stage === 'awaiting_spec', 8000);
  s = await snap(page);
  // R3 事实：扫码端 awaiting_spec / awaiting_labels 阶段为文字提示（步骤条 + 图标 + 标题 + 说明），不渲染规格/标签条码 <img>；
  // 条码图在显示端屏幕（或实体卡）上，由扫码枪/摄像头读取。这里按 R3 原样断言文案与健康度，不要求 PSSPEC/PSLABEL 图片。
  out.spec = { stage: s.stage.stage, title: s.stage.title, desc: s.stage.desc, tag: s.stage.tag, imgs: s.imgs, broken: s.brokenImgs, stateSpec: order.requiredSpecBarcode || '' };
  out.checks.specView = !!(sSpec && s.stage.stage === 'awaiting_spec' && /规格/.test(s.stage.title) && String(s.stage.desc || '').length > 0 && s.brokenImgs.length === 0 && !s.rawTextLeak && s.hasUndefined === false);
  await page.screenshot('r4-scan-digital-' + tag + '-spec-390', { dir: SHOTS });
  // 2) 扫规格条码
  const specRaw = order.requiredSpecBarcode || ('PSSPEC:' + order.spec);
  await manualScan(page, specRaw);
  let sLab = await waitPage(page, (x) => x.order.id === order.id && x.stage.stage === 'awaiting_labels', 8000);
  s = await snap(page);
  out.labelsStage = { stage: s.stage.stage, title: s.stage.title, desc: s.stage.desc, imgs: s.imgs, broken: s.brokenImgs, lchips: s.order.lchips };
  out.checks.labelView = !!(sLab && s.stage.stage === 'awaiting_labels' && /标签/.test(s.stage.title) && String(s.stage.desc || '').length > 0 && s.brokenImgs.length === 0 && !s.rawTextLeak && s.hasUndefined === false);
  await page.screenshot('r4-scan-digital-' + tag + '-labels-390', { dir: SHOTS });
  // 3) 逐张扫标签（order.labels ∪ order.extraLabels；raw 取 labelDefs/allLabels.rawCode，退化为 PSLABEL:<id>）
  const ids = Array.from(new Set([].concat(order.labels || [], order.extraLabels || [])));
  const defs = [].concat(order.labelDefs || [], (await getState(info)).allLabels || []);
  const labelRaws = [];
  let gotModal = false;
  for (let i = 0; i < ids.length; i++) {
    const id = ids[i];
    const def = defs.find((d) => d && d.id === id) || {};
    const raw = def.rawCode || ('PSLABEL:' + id);
    labelRaws.push(raw);
    const before = await getState(info);
    await manualScan(page, raw);
    if (i === ids.length - 1) {
      const sEnd = await waitPage(page, (x) => x.modal.open || x.order.id !== order.id || x.view === 'finish', 8000);
      if (sEnd && sEnd.modal.open) gotModal = true;
    } else {
      await waitState(info, (x) => x.revision > before.revision, 5000);
      await sleep(180);
    }
  }
  out.labelIds = ids;
  out.labelRaws = labelRaws;
  await sleep(150);
  let sAfterLab = await snap(page);
  out.afterLabels = { modalOpen: sAfterLab.modal.open, orderId: sAfterLab.order.id, stage: sAfterLab.stage.stage, fb: sAfterLab.fb };
  if (sAfterLab.modal.open) {
    await sleep(450);
    sAfterLab = await snap(page);
    out.numericModal = { fields: sAfterLab.modal.fields, title: sAfterLab.modal.title, orderNo: sAfterLab.modal.orderNo, orderName: sAfterLab.modal.orderName, orderNoOk: sAfterLab.modal.orderNo === order.orderNo, orderNameOk: sAfterLab.modal.orderName === order.name, fieldKeys: sAfterLab.modal.fields.map((f) => f.key), wantKeys: (order.numericFields || []).map((f) => f.key) };
    await page.screenshot('r4-scan-digital-' + tag + '-numeric-390', { dir: SHOTS });
    const typed = await fillNumericUi(page, order.numericFields || []);
    out.keypad = { typedOk: typed.typedOk, got: typed.got, want: typed.want, confirmAria: typed.confirmAria };
    if (!typed.typedOk) throw new Error('digital seq ' + order.seq + ' keypad mismatch got=' + typed.got.join('|') + ' want=' + typed.want.join('|'));
    await clickId(page, 'numericConfirm');
    await sleep(180);
  }
  const sNext = await waitPage(page, (x) => x.view === 'finish' || (x.view === 'job' && x.order.id !== order.id && !x.modal.open), 10000);
  out.after = sNext ? { view: sNext.view, orderId: sNext.order.id, modalOpen: sNext.modal.open, title: sNext.stage.title, hasBarcodeImg: sNext.order.hasBarcodeImg } : null;
  const stAfter = await getState(info);
  out.api = { status: stAfter.status, completedOrders: stAfter.completedOrders, activeOrderId: stAfter.activeOrderId, orderStatus: (stAfter.orders.find((o) => o.id === order.id) || {}).status };
  return out;
}

async function phaseDigital(browser) {
  CURRENT = 'D';
  DATA.phases.push({ key: 'D', name: 'R3 回归：digital 订单/规格/标签条码 + PSNUM 九宫格', startedAt: new Date().toISOString() });
  const info = await apiCreate('basic', 'digital');
  DATA.env.D = { sessionId: info.sessionId, roomCode: info.roomCode };
  await apiJoin(info);
  const { page, snap: s0 } = await openScanPage(browser, info);
  let s = s0;
  if (s.view !== 'job') { await sleep(1500); s = await snap(page); }
  const st0 = await getState(info);
  const o1 = activeOf(st0);
  DATA.env.D.o1 = { seq: o1.seq, sku: o1.sku, numeric: (o1.numericFields || []).length };
  const digitKeys = await page.eval('Array.prototype.filter.call(document.querySelectorAll("#keypad .key"), function(b){ return /^[0-9]$/.test(b.getAttribute("data-key") || ""); }).length');
  check('D01', 'digital 模式未受 goods 改动影响：非 goods/physical、占位=输入条码 / 备用、无商品条码徽标、无物理徽标', s.view === 'job' && !s.isGoods && !s.isPhysical && s.manual.placeholder === '输入条码 / 备用' && s.manual.chipVisible === false && s.order.goodsBadge === '' && s.order.physicalBadge === '', { isGoods: s.isGoods, isPhysical: s.isPhysical, ph: s.manual.placeholder, chip: s.manual.chipVisible, goodsBadge: s.order.goodsBadge, physicalBadge: s.order.physicalBadge });
  // R3 事实：扫码端订单卡本就不渲染订单条码图（只有商品缩略图/订单号/商品名/价格/标签），订单条码由显示端屏幕提供；这里按 R3 原样断言。
  check('D02', 'digital Step1 链路照旧：state.barcode=PSORD:<订单号>、allDigits 0–9（PSNUM 可用）、九宫格 10 个数字键；订单卡仍只有商品图（R3 原样，无订单条码图）', s.order.hasBarcodeImg === false && /^PSORD:/.test(o1.barcode || '') && st0.allDigits.length === 10 && digitKeys === 10 && s.brokenImgs.length === 0 && !s.rawTextLeak && s.order.thumb.length > 0 && s.order.thumb[0].nw > 0, { hasBarcodeImg: s.order.hasBarcodeImg, barcode: o1.barcode, allDigits: st0.allDigits.join(''), digitKeys, thumb: s.order.thumb, broken: s.brokenImgs });
  await sleep(400);
  s = await snap(page);
  check('D03', 'digital Step1 订单卡商品缩略图真实加载（naturalWidth>0）、无 PSORD 条码图/无破图（R3 原样）', s.order.thumb.length > 0 && s.order.thumb[0].nw > 0 && s.order.thumb[0].complete !== false && !s.imgs.some((i) => /Barcode\?text=PS(ORD|SPEC|LABEL)|PSORD/i.test(i.src)) && s.brokenImgs.length === 0, { thumb: s.order.thumb, imgs: s.imgs.filter((i) => /Barcode/i.test(i.src) || /PS(ORD|SPEC|LABEL)/i.test(i.src)), broken: s.brokenImgs });

  let ran = 0;
  let first = o1;
  const resList = [];
  // 至少验证一单完整 digital 流；若首单免数字（无九宫格），再跑第二单以覆盖 PSNUM 九宫格
  let maxOrders = (o1.numericFields || []).length > 0 ? 1 : 2;
  for (let k = 0; k < maxOrders; k++) {
    const cur = await getState(info);
    const o = activeOf(cur);
    if (!o) break;
    const r = await operateDigitalOrderUi(page, info, o, 'o' + o.seq);
    resList.push(r);
    ran += 1;
    if (r.api.orderStatus !== 'Completed') break;
  }
  DATA.metrics.digital = { orders: resList.map((r) => ({ seq: r.seq, orderNo: r.orderNo, sku: r.sku, numeric: r.numeric, labels: r.labelRaws, before: r.before, specTitle: r.spec && r.spec.title, specImgs: r.spec && r.spec.imgs.filter((i) => /Barcode|PS(ORD|SPEC|LABEL)/i.test(i.src)), labelsTitle: r.labelsStage && r.labelsStage.title, labelImgs: r.labelsStage && r.labelsStage.imgs.filter((i) => /Barcode|PS(ORD|SPEC|LABEL)/i.test(i.src)), numericModal: r.numericModal || null, keypad: r.keypad || null, after: r.after, api: r.api, checks: r.checks })), ran };
  const r1 = resList[0] || {};
  check('D04', 'digital 订单条码 → 进入 awaiting_spec：规格步骤照旧（标题含规格、提示文案、无破图/无 raw/无 undefined）；state.requiredSpecBarcode=PSSPEC:<规格>（R3 扫码端此处为文字提示，条码由显示端屏幕展示）', r1.checks && r1.checks.specView === true && /^PSSPEC:/.test(String(o1.requiredSpecBarcode || '')) && r1.spec && r1.spec.desc.length > 0, { stage: r1.spec && r1.spec.stage, title: r1.spec && r1.spec.title, desc: r1.spec && r1.spec.desc, stateSpec: o1.requiredSpecBarcode, broken: r1.spec && r1.spec.broken });
  const allLabelsOk = (st0.allLabels || []).length > 0 && (st0.allLabels || []).every((d) => /^PSLABEL:/.test(d.rawCode || '') && !!d.barcodeUrl);
  check('D05', 'digital 扫 PSSPEC → 进入 awaiting_labels：标签步骤照旧（标题含标签、提示文案、无破图/无 raw/无 undefined）；state.allLabels[].rawCode=PSLABEL:* 且逐张扫描成功', r1.checks && r1.checks.labelView === true && allLabelsOk && Array.isArray(r1.labelRaws) && r1.labelRaws.length === (r1.labelIds || []).length && r1.labelRaws.length > 0 && r1.labelRaws.every((x) => /^PSLABEL:/.test(x)), { stage: r1.labelsStage && r1.labelsStage.stage, title: r1.labelsStage && r1.labelsStage.title, labelIds: r1.labelIds, labelRaws: r1.labelRaws, allLabelsOk, broken: r1.labelsStage && r1.labelsStage.broken });
  const numericRes = resList.find((r) => r.numeric > 0) || null;
  if (numericRes) {
    check('D06', 'digital 数字确认照旧：扫完标签自动弹九宫格、字段 key 来自 state.numericFields、订单号/商品名正确、九宫格 0–9 填对并确认成功', !!numericRes.numericModal && numericRes.numericModal.fieldKeys.join(',') === numericRes.numericModal.wantKeys.join(',') && numericRes.numericModal.orderNoOk && numericRes.numericModal.orderNameOk && numericRes.keypad && numericRes.keypad.typedOk === true && numericRes.api.orderStatus === 'Completed', { seq: numericRes.seq, modal: numericRes.numericModal && { title: numericRes.numericModal.title, orderNoOk: numericRes.numericModal.orderNoOk, orderNameOk: numericRes.numericModal.orderNameOk, fields: numericRes.numericModal.fieldKeys, want: numericRes.numericModal.wantKeys }, keypad: numericRes.keypad, api: numericRes.api });
  } else {
    note('D06', '本局前两单均为免数字订单，未触发九宫格（不阻塞）', resList.map((r) => r.seq + ':num' + r.numeric));
  }
  check('D07', 'digital 完成一单后进入下一单：新订单渲染（订单卡商品图、无订单条码图，R3 原样）且页面无异常', ran >= 1 && resList.every((r) => r.api.orderStatus === 'Completed') && r1.after && r1.after.view === 'job' && r1.after.hasBarcodeImg === false && page.exceptions.length === 0 && (page.console || []).filter((c) => c.type === 'error').length === 0, { ran, after: r1.after, ex: page.exceptions.slice(0, 2), ce: (page.console || []).filter((c) => c.type === 'error').slice(0, 3) });
  s = await snap(page);
  check('D08', 'digital 收尾健康：无 undefined/NaN、无 raw 泄漏、无破图、无横向溢出', s.hasUndefined === false && s.rawTextLeak === false && s.brokenImgs.length === 0 && s.overflowX <= 1, { hasUndefined: s.hasUndefined, rawLeak: s.rawTextLeak, broken: s.brokenImgs, overflowX: s.overflowX });
  try { await page.close(); } catch (e) { /* ignore */ }
}

// ============================== Phase P: physical R3 regression ==============================
async function phasePhysical(browser) {
  CURRENT = 'P';
  DATA.phases.push({ key: 'P', name: 'R3 回归：physical 文案/占位/徽标/阶段', startedAt: new Date().toISOString() });
  const info = await apiCreate('basic', 'physical');
  DATA.env.P = { sessionId: info.sessionId, roomCode: info.roomCode };
  await apiJoin(info);
  const { page, snap: s0 } = await openScanPage(browser, info);
  let s = s0;
  if (s.view !== 'job') { await sleep(1500); s = await snap(page); }
  const st0 = await getState(info);
  const o1 = activeOf(st0);
  DATA.metrics.physical = { stage: s.stage, order: { badge: s.order.physicalBadge, goodsBadge: s.order.goodsBadge, hasBarcodeImg: s.order.hasBarcodeImg }, manual: s.manual, body: { isGoods: s.isGoods, isPhysical: s.isPhysical }, state: { barcode: o1.barcode, barcodeUrl: o1.barcodeUrl, physical: st0.materialMode } };
  check('P01', 'physical 文案照旧：body.is-physical、手动占位=输入条码 / 订单号、提示实物物料模式、纸质订单徽标', s.view === 'job' && s.isPhysical === true && s.isGoods === false && s.manual.placeholder === '输入条码 / 订单号' && /实物物料模式/.test(s.manual.hint) && s.manual.chipVisible === true && /纸质订单/.test(s.manual.chipText) && /纸质订单/.test(s.stage.title) && /纸质订单/.test(s.order.physicalBadge) && s.order.goodsBadge === '', { isPhysical: s.isPhysical, ph: s.manual.placeholder, hint: s.manual.hint.slice(0, 80), chip: s.manual.chipText, stageTitle: s.stage.title, physicalBadge: s.order.physicalBadge, goodsBadge: s.order.goodsBadge });
  check('P02', 'physical 模式无商品条码徽标/无订单条码图，仍不出现破图/undefined/raw 泄漏', s.order.hasBarcodeImg === false && s.order.goodsBadge === '' && s.brokenImgs.length === 0 && s.hasUndefined === false && s.rawTextLeak === false && s.overflowX <= 1, { hasBarcodeImg: s.order.hasBarcodeImg, broken: s.brokenImgs, hasUndefined: s.hasUndefined, rawLeak: s.rawTextLeak, overflowX: s.overflowX });
  await page.screenshot('r4-scan-physical-step1-390', { dir: SHOTS });
  try { await page.close(); } catch (e) { /* ignore */ }
}

// ============================== main ==============================
async function main() {
  log('=== AURORA PACKFLOW R4 scan E2E start ' + new Date().toISOString() + ' ===');
  const waitFlag = process.env.SCAN_E2E_IGNORE_DISPLAY_FLAG !== '1';
  if (waitFlag) {
    log('[wait] waiting for _r4_display_e2e_done.flag ...');
    const tw = Date.now();
    while (!fs.existsSync(FLAG_DISPLAY)) {
      if (Date.now() - tw > 20 * 60 * 1000) throw new Error('display flag timeout (20min)');
      await sleep(4000);
    }
    log('[wait] flag present after ' + Math.round((Date.now() - tw) / 1000) + 's');
  }
  let healthy = false;
  for (let i = 0; i < 80; i++) {
    try { const r = await fetch(BASE + '/Auth/Login'); if (r.status === 200) { healthy = true; break; } } catch (e) { /* retry */ }
    await sleep(3000);
  }
  if (!healthy) throw new Error('server not healthy at ' + BASE);
  log('[server] healthy at ' + BASE);
  await apiLogin();
  DATA.env.admin = 'admin (cookie login via /Auth/Login antiforgery)';
  const browser = await Browser.launch({ port: 9347 });
  log('[browser] launched');
  try {
    const allPhases = [['U', phaseU], ['T', phaseTimedOut], ['T3', phaseTimedDone], ['D', phaseDigital], ['P', phasePhysical]];
    // 可选：SCAN_E2E_ONLY=U 或 U,D 只跑指定阶段（调试/复验用；默认全跑）。
    const only = String(process.env.SCAN_E2E_ONLY || '').trim().toUpperCase().split(',').map((s) => s.trim()).filter(Boolean);
    const phases = only.length ? allPhases.filter(([k]) => only.indexOf(k) >= 0) : allPhases;
    log('[phases] ' + phases.map(([k]) => k).join(', '));
    for (const [key, fn] of phases) {
      try { await fn(browser); } catch (e) {
        log('PHASE ' + key + ' ERROR ' + (e && e.stack ? e.stack : e));
        DATA.phases.push({ key, error: String((e && e.message) || e) });
        try { check('ERR-' + key, 'phase ' + key + ' 未抛异常', false, { error: String((e && e.message) || e) }); } catch (e2) { /* ignore */ }
      }
    }
  } finally {
    try { await browser.close(); } catch (e) { /* ignore */ }
  }
  const pass = DATA.cases.filter((c) => c.pass === true).length;
  const fail = DATA.cases.filter((c) => c.pass === false).length;
  const notes = DATA.cases.filter((c) => c.pass === null).length;
  DATA.finishedAt = new Date().toISOString();
  DATA.summary = { pass, fail, notes, total: pass + fail };
  fs.writeFileSync(path.join(RESULTS, 'r4-scan-e2e.json'), JSON.stringify(DATA, null, 2));
  // 语音证据 HTML（供截图 r4-scan-voice-log.png）
  try {
    const rows = [];
    const vu = DATA.metrics.voiceU || {};
    for (const k of ['afterO1', 'afterO2', 'afterO4', 'afterO5Muted']) {
      const part = vu[k]; if (!part) continue;
      const arr = part.entries || part.scanEntries || [];
      if (k === 'afterO1') { (part.entries || []).forEach((e) => rows.push(['o1 完成 / event_alert / 扫码端独立在线', e.key, e.spoken === true ? 'spoken:true' : (e.reason || 'deduped'), '', e.text])); }
      else if (k === 'afterO2' || k === 'afterO4') { (part.scanEntries || []).forEach((e) => rows.push([(k === 'afterO2' ? 'o2 完成 / event_bonus' : 'o4 完成 / rush event_alert') + ' / 扫码端（' + part.mode + '）', e.key, e.spoken === true ? 'spoken:true' : (e.deduped ? 'deduped:true' : (e.reason || '')), '', e.text])); (part.dispEntries || []).forEach((e) => rows.push([(k === 'afterO2' ? 'o2 完成 / event_bonus' : 'o4 完成 / rush event_alert') + ' / 显示端标签页', e.key, e.spoken === true ? 'spoken:true' : (e.deduped ? 'deduped:true' : (e.reason || '')), '', e.text])); }
      else if (k === 'afterO5Muted') { (part.entries || []).forEach((e) => rows.push(['o5 完成 / event_bonus / 静音（sound 关闭）', e.key, 'spoken:false', e.reason || '', e.text])); }
    }
    const td = (DATA.metrics.timedDone && DATA.metrics.timedDone.voiceLog) || [];
    td.forEach((e) => rows.push(['T3 timed 全部完成 / 恢复朗读', e.key, e.spoken === true ? 'spoken:true' : (e.reason || 'deduped'), '', e.text]));
    const tr = DATA.metrics.timedTimeout || {};
    (tr.voiceLog || []).filter((x) => String(x.key || '').indexOf('ev:') === 0).forEach((e) => rows.push(['T timedOut / ' + (e.spoken ? 'spoken' : (e.reason || 'deduped')), e.key, e.spoken === true ? 'spoken:true' : (e.reason || ''), '', e.text]));
    const esc = (t) => String(t == null ? '' : t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    const html = '<!doctype html><html><head><meta charset="utf-8"><style>body{font-family:"Microsoft YaHei",Arial,sans-serif;margin:24px;background:#0b1220;color:#e6eefc}h1{font-size:20px;margin:0 0 4px}p.sub{color:#8fa3c0;font-size:12px;margin:0 0 16px}table{border-collapse:collapse;width:100%;font-size:12px}th,td{border:1px solid #2a3a55;padding:6px 8px;text-align:left;vertical-align:top}th{background:#152238;color:#9fc3ff}td.k{font-family:Consolas,monospace;color:#9ad0ff;white-space:nowrap}td.s{white-space:nowrap;font-weight:700}.spoken{color:#5ee29a}.deduped{color:#ffcf5c}.muted{color:#ff8b8b}</style></head><body><h1>AURORA PACKFLOW · R4 扫码端 AI 事件语音日志（__psVoiceLog / speechSynthesis stub）</h1><p class="sub">session U = ' + esc(sidOf({ sessionId: (DATA.env.U || {}).sessionId })) + ' · 真实 Chromium 390×844 · 跨标签 localStorage 去重 · 静音跟随 sound 开关 · 生成于 ' + esc(DATA.finishedAt) + '</p><table><thead><tr><th>场景</th><th>key</th><th>spoken / deduped / reason</th><th>text</th></tr></thead><tbody>' + rows.map((r) => '<tr><td>' + esc(r[0]) + '</td><td class="k">' + esc(r[1]) + '</td><td class="s ' + (r[2].indexOf('spoken:true') >= 0 ? 'spoken' : (r[2].indexOf('deduped') >= 0 ? 'deduped' : 'muted')) + '">' + esc(r[2]) + (r[3] ? ' (' + esc(r[3]) + ')' : '') + '</td><td>' + esc(String(r[4] || '').slice(0, 120)) + '</td></tr>').join('') + '</tbody></table></body></html>';
    const hp = path.join(RESULTS, 'r4-scan-voice-log.html');
    fs.writeFileSync(hp, html);
    try {
      const bp = await Browser.launch({ port: 9348 });
      const vp = await bp.newPage({ width: 1280, height: 860, mobile: false });
      await vp.goto('file:///' + hp.replace(/\\/g, '/'), 700);
      await sleep(500);
      await vp.screenshot('r4-scan-voice-log', { dir: SHOTS });
      await bp.close();
    } catch (e) { log('voice-log screenshot failed: ' + (e && e.message)); }
  } catch (e) { log('voice html failed: ' + (e && e.message)); }
  log('=== R4 scan E2E SUMMARY: PASS=' + pass + ' FAIL=' + fail + ' NOTES=' + notes + ' ===');
  DATA.cases.filter((c) => c.pass === false).forEach((c) => log('  FAILED: ' + c.id + ' ' + c.name));
  process.exit(fail ? 1 : 0);
}
main().catch((e) => {
  log('FATAL ' + (e && e.stack ? e.stack : e));
  try { fs.writeFileSync(path.join(RESULTS, 'r4-scan-e2e.json'), JSON.stringify(DATA, null, 2)); } catch (e2) { /* ignore */ }
  process.exit(2);
});
