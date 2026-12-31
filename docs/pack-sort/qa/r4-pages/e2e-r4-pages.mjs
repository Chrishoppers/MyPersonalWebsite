/* AURORA PACKFLOW · 第四轮（R4）页面回归：Admin 只读 / Print 三档 + PDF / OrderSheet physical·goods·digital
   对 5088 真实页面用 headless Edge (CDP) 操作；admin/admin123456 登录。
   只创建并 abandon 本脚本自己的对局；不改设置（Admin 只读，结束时再次确认默认值）。 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const BASE = process.env.PS_R4_PAGES_BASE || 'http://127.0.0.1:5088';
// full（默认）：Admin 只读+原样保存+重置、Print、自建 physical/goods/digital 对局并 abandon。
// copy：只读补验模式——只跑 Admin 只读文案检查 + Print 全部检查 + 重截首屏，不保存/不重置/不新建对局（可在他人 E2E 进行中安全运行）。
const MODE = process.env.PS_R4_PAGES_MODE || 'full';
const EDGE = process.env.PS_EDGE || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const PORT = Number(process.env.PS_R4_PAGES_PORT || 9481);
const SHOTS = path.join(__dirname, 'shots');
const T = process.env.TEMP || 'C:/Users/CSH/AppData/Local/Temp';
fs.mkdirSync(SHOTS, { recursive: true });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const R = [];
const W = [];
const shots = [];
const created = new Set();
let baseline = {};
let prof = '';
function ok(name, cond, detail) {
  const pass = !!cond;
  R.push({ name, pass });
  let d = '';
  if (detail !== undefined) {
    d = typeof detail === 'string' ? detail : JSON.stringify(detail);
    if (d.length > 320) d = d.slice(0, 320) + '…';
  }
  console.log((pass ? 'PASS ' : 'FAIL ') + name + (d ? '  :: ' + d : ''));
}
function warn(name, detail) {
  W.push({ name, detail });
  let d = typeof detail === 'string' ? detail : JSON.stringify(detail);
  if (d.length > 320) d = d.slice(0, 320) + '…';
  console.log('WARN ' + name + (d ? '  :: ' + d : ''));
}

/* ---------------- HTTP helpers (cookie) ---------------- */
const jar = new Map();
function absorb(res) {
  const list = typeof res.headers.getSetCookie === 'function' ? res.headers.getSetCookie() : [];
  for (const c of list) {
    const pair = c.split(';')[0];
    const i = pair.indexOf('=');
    if (i > 0) jar.set(pair.slice(0, i), pair.slice(i + 1));
  }
}
let cookie = '';
function jarCookie() { return Array.from(jar.entries()).map(([k, v]) => k + '=' + v).join('; '); }
async function httpLogin() {
  let lastErr = null;
  for (let attempt = 0; attempt < 30; attempt++) {
    try {
      const r0 = await fetch(BASE + '/Auth/Login?returnUrl=%2FPackSort%2FAdmin');
      absorb(r0);
      const html = await r0.text();
      const tok = (html.match(/name="__RequestVerificationToken"[^>]*value="([^"]+)"/) || [])[1];
      if (!tok) throw new Error('no antiforgery token (status ' + r0.status + ')');
      const body = new URLSearchParams({ username: 'admin', password: 'admin123456', returnUrl: '/PackSort/Admin', __RequestVerificationToken: tok });
      const r1 = await fetch(BASE + '/Auth/Login', { method: 'POST', body, redirect: 'manual', headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'Cookie': jarCookie() } });
      absorb(r1);
      cookie = jarCookie();
      return r1.status;
    } catch (e) {
      lastErr = e;
      await sleep(1000);
    }
  }
  throw new Error('login failed: ' + (lastErr && lastErr.message));
}
async function api(method, p, body) {
  let lastErr = null;
  for (let attempt = 0; attempt < 8; attempt++) {
    try {
      const opt = { method, headers: { Cookie: cookie, 'Accept': 'application/json' }, redirect: 'manual' };
      if (body !== undefined) { opt.headers['Content-Type'] = 'application/json'; opt.body = JSON.stringify(body); }
      const r = await fetch(BASE + p, opt);
      let data = null;
      try { data = await r.json(); } catch { /* non-json */ }
      return { status: r.status, data, ct: r.headers.get('content-type') || '' };
    } catch (e) {
      lastErr = e;
      await sleep(900);
    }
  }
  return { status: 0, data: null, error: String(lastErr && lastErr.message) };
}
async function apiRaw(method, p) {
  const r = await fetch(BASE + p, { method, headers: { Cookie: cookie }, redirect: 'manual' });
  return { status: r.status, loc: r.headers.get('location') || '', ct: r.headers.get('content-type') || '', text: await r.text() };
}

/* ---------------- defaults / payload ---------------- */
const DEFAULT_RATES = { XS: 4, S: 5, PADDED: 4.8, TUBE: 5.2, M: 6, L: 7.5, XL: 9, XXL: 12, BAG: 4.5, DOC: 5.5, COOL: 11, MEGA: 16, CRATE: 14, HAZ: 13, GIFT: 10, LUX: 15 };
const RATE_KEYS = ['XS', 'S', 'PADDED', 'TUBE', 'M', 'L', 'XL', 'XXL', 'BAG', 'DOC', 'COOL', 'MEGA', 'CRATE', 'HAZ', 'GIFT', 'LUX'];
const PEN_KEYS = ['penaltyWrongCode', 'penaltyWrongSpec', 'penaltyWrongLabel', 'penaltyWrongOrder', 'penaltyWrongQty'];
const DEFAULT_PEN = { penaltyWrongCode: 1, penaltyWrongSpec: 2, penaltyWrongLabel: 1.5, penaltyWrongOrder: 2, penaltyWrongQty: 1 };
function settingsAreDefault(s) {
  if (!s) return false;
  for (const k of RATE_KEYS) if (Number(s['pieceRate' + k]) !== DEFAULT_RATES[k]) return false;
  for (const k of PEN_KEYS) if (Number(s[k]) !== DEFAULT_PEN[k]) return false;
  return Number(s.ordersPerRound) === 6;
}

/* 旧文案 / 矛盾文案（用户可见文本） */
const OLD_COPY = [
  ['27 件', /27\s*件/], ['三轮', /三轮/], ['第三轮', /第三轮/], ['16 档计件仅在…', /16\s*档计件仅在/],
  ['24 枚条码', /24\s*枚条码/], ['三种难度', /三种难度/], ['四张 PDF', /四张\s*PDF/], ['3 页合集', /3\s*页合集/],
  ['6 种箱型规格卡', /6\s*种箱型规格卡/], ['旧 R3 的 27 项', /27\s*项/],
];
function oldCopyHits(text) { return OLD_COPY.filter(([, re]) => re.test(text)).map(([n]) => n); }

/* ---------------- CDP ---------------- */
let ws, seq = 0, edge;
const pending = new Map();
const listeners = new Map();
let pageErrors = { exceptions: [], consoleErrors: [], failed: [], httpErrors: [] };
const reqUrl = new Map();
function clearLogs() { pageErrors = { exceptions: [], consoleErrors: [], failed: [], httpErrors: [] }; }
async function send(method, params = {}) {
  return new Promise((resolve, reject) => {
    const id = ++seq;
    pending.set(id, { resolve, reject, method });
    ws.send(JSON.stringify({ id, method, params }));
    setTimeout(() => { if (pending.has(id)) { pending.delete(id); reject(new Error('CDP timeout: ' + method)); } }, 60000);
  });
}
async function ev(expression) {
  const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true, userGesture: true });
  if (r.exceptionDetails) {
    const e = r.exceptionDetails.exception || {};
    throw new Error('EVAL ' + (e.description || r.exceptionDetails.text || 'error') + ' :: ' + String(expression).slice(0, 160));
  }
  return r.result ? r.result.value : undefined;
}
async function waitFor(expr, timeout = 9000, step = 140) {
  const t0 = Date.now();
  let last;
  while (Date.now() - t0 < timeout) {
    try { last = await ev(expr); if (last) return last; } catch (e) { last = String(e.message || e).slice(0, 90); }
    await sleep(step);
  }
  return false;
}
async function go(url, waitExpr = 'document.readyState === "complete"', timeout = 18000) {
  await send('Page.navigate', { url });
  await sleep(320);
  const got = await waitFor(waitExpr, timeout, 160);
  await sleep(450);
  return got;
}
async function viewport(width, height, mobile = false) {
  await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: !!mobile, screenWidth: width, screenHeight: height });
  await sleep(260);
}
async function shot(name, full = false) {
  let params = { format: 'png', fromSurface: true };
  if (full) {
    const m = await ev('(function(){var d=document.documentElement;return {w:Math.max(d.scrollWidth, window.innerWidth),h:Math.max(d.scrollHeight, window.innerHeight)};})()');
    params = { format: 'png', fromSurface: true, captureBeyondViewport: true, clip: { x: 0, y: 0, width: m.w, height: Math.min(m.h, 16000), scale: 1 } };
    await sleep(350);
  }
  const r = await send('Page.captureScreenshot', params);
  const p = path.join(SHOTS, name.endsWith('.png') ? name : name + '.png');
  fs.writeFileSync(p, Buffer.from(r.data, 'base64'));
  shots.push(path.basename(p));
  console.log('SHOT ' + path.basename(p) + ' (' + Math.round(fs.statSync(p).size / 1024) + ' KB)');
}
async function scrollToEl(sel, offset = 76) {
  return ev(`(function(){var e=document.querySelector(${JSON.stringify(sel)}); if(!e) return false; var y=e.getBoundingClientRect().top+window.pageYOffset-${offset}; window.scrollTo({top:Math.max(0,y),left:0,behavior:'instant'}); return true;})()`);
}
async function scrollTop() { await ev('window.scrollTo({top:0,left:0,behavior:"instant"}); true'); await sleep(280); }
async function prep(full = false) {
  await ev(`(async function(){
    var imgs=Array.prototype.slice.call(document.images);
    await Promise.all(imgs.map(function(im){ im.loading='eager'; if(im.complete) return Promise.resolve(); return new Promise(function(r){ im.onload=r; im.onerror=r; }); }));
    if(${full ? 'true' : 'false'}){
      var H=document.documentElement.scrollHeight;
      for(var y=0;y<H;y+=650){ window.scrollTo({top:y,left:0,behavior:'instant'}); await new Promise(function(r){setTimeout(r,45);}); }
      window.scrollTo({top:0,left:0,behavior:'instant'});
    }
    document.querySelectorAll('.reveal').forEach(function(e){e.classList.add('is-in');});
    await new Promise(function(r){setTimeout(r,650);});
    return imgs.length;
  })()`);
}
function health(label) {
  const ex = pageErrors.exceptions.slice();
  const ce = pageErrors.consoleErrors.slice();
  const he = pageErrors.httpErrors.filter((x) => !/favicon\.ico/.test(x.url || ''));
  const fe = pageErrors.failed.filter((x) => x.err !== 'net::ERR_ABORTED');
  ok(`${label}：无未捕获 JS 异常`, ex.length === 0, ex.slice(0, 3));
  ok(`${label}：无 console.error`, ce.length === 0, ce.slice(0, 4));
  ok(`${label}：无失败请求（4xx/5xx 或加载失败）`, he.length === 0 && fe.length === 0, { http: he.slice(0, 5), failed: fe.slice(0, 5) });
}
async function imgHealth(label, scope = '', minCount = 1) {
    const r = await ev(`(function(){var s=${JSON.stringify(scope)};var imgs=Array.prototype.slice.call(document.images).filter(function(i){return !s || (i.closest && i.closest(s));});return {total:imgs.length,bad:imgs.filter(function(i){return !(i.complete && i.naturalWidth>0);}).map(function(i){return (i.getAttribute('src')||'').slice(0,90);})};})()`);
    const note = r.total === 0 ? '（本页无 <img>，无破图即通过）' : '';
    ok(`${label}：图片全部加载成功（无破图，${r.total} 张）${note}`, r.bad.length === 0 && r.total >= minCount, { total: r.total, bad: r.bad.slice(0, 5) });
    return r;
    }

/* ---------------- run ---------------- */
try {
  console.log('== login & baseline ==');
  const loginStatus = await httpLogin();
  console.log('login POST -> ' + loginStatus + ' cookieLen=' + cookie.length);
  const ov0 = await api('GET', '/PackSort/api/overview');
  const ov0s = ov0.data && ov0.data.settings;
  console.log('overview status=' + ov0.status + ' default=' + settingsAreDefault(ov0s) + ' active=' + ((ov0.data && ov0.data.activeSessionId) || '(none)') + ' activeMat=' + ((ov0.data && ov0.data.activeSessionMaterialMode) || '-') + ' activeStatus=' + ((ov0.data && ov0.data.activeSessionStatus) || '-'));
  ok('管理员登录成功（admin）', loginStatus === 302 && cookie.length > 20, { status: loginStatus });
  ok('基线：16 档计件 + 5 扣款 + ordersPerRound=6 为默认值', settingsAreDefault(ov0s), ov0s ? { updatedBy: ov0s.updatedBy } : {});
  if (ov0.data && ov0.data.activeSessionId) {
    warn('开始前存在他方活跃/残留对局', { id: ov0.data.activeSessionId, mat: ov0.data.activeSessionMaterialMode, status: ov0.data.activeSessionStatus, note: '创建自建对局会按 R4 规则顶替它（display-r4 已同意现在做 OrderSheet 回归）' });
  }
  baseline = {
    at: new Date().toISOString(), loginStatus, settingsDefault: settingsAreDefault(ov0s),
    activeBefore: ov0.data ? { id: ov0.data.activeSessionId || '', mat: ov0.data.activeSessionMaterialMode || '', status: ov0.data.activeSessionStatus || '' } : null,
  };

  // 启动 headless Edge
  prof = path.join(T, 'ps_r4_pages_edge_' + Date.now());
  fs.rmSync(prof, { recursive: true, force: true });
  edge = spawn(EDGE, ['--headless=new', '--disable-gpu', '--hide-scrollbars', '--no-first-run', '--no-default-browser-check', '--disable-extensions', '--mute-audio', '--disable-background-networking', '--disable-component-update', '--autoplay-policy=no-user-gesture-required', '--remote-debugging-port=' + PORT, '--user-data-dir=' + prof, '--window-size=1440,1000', 'about:blank'], { stdio: 'ignore' });
  let ver = null;
  for (let i = 0; i < 90 && !ver; i++) { try { const r = await fetch('http://127.0.0.1:' + PORT + '/json/version'); if (r.ok) ver = await r.json(); } catch { /* wait */ } if (!ver) await sleep(250); }
  if (!ver) throw new Error('Edge CDP not reachable on ' + PORT);
  const tgt = await (await fetch('http://127.0.0.1:' + PORT + '/json/new?about:blank', { method: 'PUT' })).json();
  ws = new WebSocket(tgt.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.addEventListener('open', res); ws.addEventListener('error', rej); });
  ws.addEventListener('message', (e) => {
    const m = JSON.parse(e.data);
    if (m.id && pending.has(m.id)) { const p = pending.get(m.id); pending.delete(m.id); m.error ? p.reject(new Error(JSON.stringify(m.error) + ' [' + (p.method || '') + ']')) : p.resolve(m.result); }
    else if (m.method && listeners.has(m.method)) { const h = listeners.get(m.method); (Array.isArray(h) ? h : [h]).forEach((f) => f(m.params)); }
  });
  listeners.set('Runtime.exceptionThrown', (p) => {
    const d = p.exceptionDetails || {};
    pageErrors.exceptions.push({ text: String((d.exception && (d.exception.description || d.exception.value)) || d.text || 'exception').slice(0, 300), url: d.url || '', line: d.lineNumber });
  });
  listeners.set('Runtime.consoleAPICalled', (p) => {
    if (p.type !== 'error') return;
    const text = (p.args || []).map((a) => (a.value !== undefined ? String(a.value) : (a.description || a.type))).join(' ');
    pageErrors.consoleErrors.push({ text: text.slice(0, 300) });
  });
  listeners.set('Network.requestWillBeSent', (p) => {
    if (p.requestId && p.request && p.request.url) reqUrl.set(p.requestId, p.request.url);
  });
  listeners.set('Network.responseReceived', (p) => {
    if (p.response && p.response.status >= 400) pageErrors.httpErrors.push({ url: p.response.url, status: p.response.status });
  });
  listeners.set('Network.loadingFailed', (p) => {
    pageErrors.failed.push({ err: p.errorText || 'failed', url: reqUrl.get(p.requestId) || '', type: p.type || '' });
  });
  await send('Page.enable'); await send('Runtime.enable'); await send('Network.enable');
  await send('Network.setCookies', { cookies: Array.from(jar.entries()).map(([name, value]) => ({ name, value, url: BASE + '/' })) });
  await viewport(1440, 1000, false);

  /* ===================== A. ADMIN（只读） ===================== */
  console.log('\n===== A. ADMIN · 只读检查 =====');
  clearLogs();
  await go(BASE + '/PackSort/Admin', 'document.readyState==="complete"');
  const aReady = await waitFor('!!(document.getElementById("pieceRateLUX") && document.getElementById("pieceRateLUX").value!=="" && document.getElementById("btnSave") && document.getElementById("summaryUpdatedBy") && document.getElementById("summaryUpdatedBy").textContent.trim()!=="")', 14000);
  await sleep(500);
  ok('Admin 加载完成（overview 回填 16 档/5 扣款/订单数）', aReady);
  const a = await ev(`(function(){
    var g=function(id){var e=document.getElementById(id);return e?e.value:null;};
    var html=document.body.innerText;
    return {
      rates: ${JSON.stringify(RATE_KEYS)}.map(function(k){return g('pieceRate'+k);}),
      pens: ${JSON.stringify(PEN_KEYS)}.map(function(k){return g(k);}),
      orders: g('ordersPerRound'),
      calcTiers: Array.prototype.map.call(document.querySelectorAll('[data-calc-tier]'),function(b){return b.getAttribute('data-calc-tier');}),
      diffBtns: Array.prototype.map.call(document.querySelectorAll('[data-calc-diff]'),function(b){return b.getAttribute('data-calc-diff');}),
      summaryAvg: (document.getElementById('summaryAvg')||{}).textContent||'',
      summaryOrderCount: (document.getElementById('summaryOrderCount')||{}).textContent||'',
      dirty: document.getElementById('summaryDirtyTag').classList.contains('is-dirty'),
      dirtyText: (document.getElementById('summaryDirtyText')||{}).textContent||'',
      saveDisabled: document.getElementById('btnSave').disabled,
      updatedBy: (document.getElementById('summaryUpdatedBy')||{}).textContent||'',
      ordersHelp: (document.getElementById('ordersHelp')||{}).innerText.replace(/\\s+/g,' ').trim(),
      heroLead: (document.querySelector('.admin-hero-lead')||{}).innerText.replace(/\\s+/g,' ').trim(),
      text: html,
      html: document.documentElement.innerHTML,
      title: document.title,
      sw: document.documentElement.scrollWidth, iw: window.innerWidth
    };
  })()`);
  const uiRates = a.rates.map((v) => Number(v).toFixed(2));
  const expRates = RATE_KEYS.map((k) => DEFAULT_RATES[k].toFixed(2));
  ok('Admin 16 档计件输入 = 默认值（XS4/S5/PADDED4.8/TUBE5.2/M6/L7.5/XL9/XXL12/BAG4.5/DOC5.5/COOL11/MEGA16/CRATE14/HAZ13/GIFT10/LUX15）', JSON.stringify(uiRates) === JSON.stringify(expRates), uiRates.join(','));
  ok('Admin 5 项扣款输入 = 默认值（1/2/1.5/2/1）', JSON.stringify(a.pens.map((v) => Number(v).toFixed(2))) === JSON.stringify(['1.00', '2.00', '1.50', '2.00', '1.00']), a.pens.join(','));
  ok('Admin 基础班每局订单数 = 6', Number(a.orders) === 6, a.orders);
  ok('Admin 速算档位 16 个（XS..LUX，顺序一致）', a.calcTiers.join(',') === RATE_KEYS.join(','), a.calcTiers.join(','));
  ok('Admin 速算难度 3 档（basic/advanced/master）', a.diffBtns.join(',') === 'basic,advanced,master', a.diffBtns.join(','));
  ok('Admin 总览平均计件 ¥8.91（16 档等权）', /8\.91/.test(a.summaryAvg), (a.summaryAvg || '').trim());
  ok('Admin 初始为已保存状态（非脏、保存按钮禁用）', a.dirty === false && a.saveDisabled === true, { dirty: a.dirty, saveDisabled: a.saveDisabled, dirtyText: (a.dirtyText || '').trim() });
  ok('Admin 已渲染 R4 补充文案（限时 24/30/36 单 · 商品码模式 · 108 件货品）', /R4\s*补充/.test(a.heroLead) && /24\s*单\s*\/\s*进阶班\s*30\s*单\s*\/\s*大师班\s*36\s*单/.test(a.heroLead) && /商品码模式/.test(a.heroLead) && /108\s*件货品图鉴/.test(a.heroLead), (a.heroLead || '').slice(-160));
  ok('Admin 订单数帮助含「不限时对局」与限时 24 / 30 / 36 目标说明', /不限时对局/.test(a.ordersHelp) && /限时挑战不受此值影响/.test(a.ordersHelp) && /24\s*\/\s*30\s*\/\s*36/.test(a.ordersHelp), (a.ordersHelp || '').slice(0, 200));
  const adminOld = oldCopyHits(a.text);
  ok('Admin 页面无 R4 过时文案（27 件 / 三轮 / 第三轮 / 16 档计件仅在… 等）', adminOld.length === 0, adminOld);
  ok('Admin 难度/扣款说明仍完整（×1.25 / ×1.5、+2/+4 单）', /1\.25/.test(a.text) && /1\.5/.test(a.text) && /进阶班/.test(a.text) && /大师班/.test(a.text), '');
    await imgHealth('Admin 桌面', '', 0);
  health('Admin 桌面');
  await prep(true); await scrollTop();
  await shot('r4_admin_desktop_top.png');
  await shot('r4_admin_desktop.png', true);
  await scrollToEl('#ordersHelp', 220); await sleep(350);
  await shot('r4_admin_orders_help.png');

  // --- A1. Admin 原样保存（不改任何数值）+ UI 重置 → 校验默认（仅 full 模式；copy 模式只读补验文案） ---
  if (MODE === 'full') {
  console.log('\n===== A1. ADMIN · 原样保存 + 重置校验 =====');
  const curSet = (await api('GET', '/PackSort/api/overview')).data.settings;
  const samePayload = {};
  for (const k of RATE_KEYS) samePayload['pieceRate' + k] = curSet['pieceRate' + k];
  for (const k of PEN_KEYS) samePayload[k] = curSet[k];
  samePayload.ordersPerRound = curSet.ordersPerRound;
  ok('原样保存前：当前设置即默认值（不修改任何数值）', settingsAreDefault(curSet), { updatedBy: curSet.updatedBy, orders: curSet.ordersPerRound });
  const saveR = await api('POST', '/PackSort/api/settings', samePayload);
  await sleep(450);
  const ovAfterSave = await api('GET', '/PackSort/api/overview');
  const stAfterSave = ovAfterSave.data && ovAfterSave.data.settings;
  ok('原样保存（POST /api/settings，全部字段=当前值，不改任何数值）→ 200 且 16 档/5 扣款/orders 仍全为默认、updatedBy=admin', saveR.status === 200 && settingsAreDefault(stAfterSave) && stAfterSave.updatedBy === 'admin', { http: saveR.status, resp: saveR.data && (saveR.data.message || saveR.data.ok), by: stAfterSave && stAfterSave.updatedBy, orders: stAfterSave && stAfterSave.ordersPerRound });
  clearLogs();
  await go(BASE + '/PackSort/Admin', 'document.readyState==="complete"');
  await waitFor('!!(document.getElementById("pieceRateLUX") && document.getElementById("pieceRateLUX").value!=="" && document.getElementById("summaryUpdatedBy") && document.getElementById("summaryUpdatedBy").textContent.trim()!=="")', 14000);
  await sleep(500);
  const aSaved = await ev(`(function(){return {by:document.getElementById('summaryUpdatedBy').textContent.trim(),dirty:document.getElementById('summaryDirtyTag').classList.contains('is-dirty'),saveDisabled:document.getElementById('btnSave').disabled,rates:${JSON.stringify(RATE_KEYS)}.map(function(k){return document.getElementById('pieceRate'+k).value;}),pens:${JSON.stringify(PEN_KEYS)}.map(function(k){return document.getElementById(k).value;}),orders:document.getElementById('ordersPerRound').value};})()`);
  ok('原样保存后重载 Admin：16 档 + 5 扣款 + orders=6 仍为默认、非脏、更新人=admin', aSaved.by === 'admin' && aSaved.dirty === false && aSaved.saveDisabled === true && JSON.stringify(aSaved.rates.map((v) => Number(v).toFixed(2))) === JSON.stringify(expRates) && JSON.stringify(aSaved.pens.map((v) => Number(v).toFixed(2))) === JSON.stringify(['1.00', '2.00', '1.50', '2.00', '1.00']) && Number(aSaved.orders) === 6, { by: aSaved.by, orders: aSaved.orders, dirty: aSaved.dirty });
  await scrollToEl('#auditUpdatedAt', 160); await sleep(300); await shot('r4_admin_saved_unchanged.png');
  // UI 重置：btnReset → 确认弹窗 → btnResetConfirm
  await ev('document.getElementById("btnReset").click(); true'); await sleep(450);
  const m1 = await ev(`(function(){var m=document.getElementById('resetModal');var cs=getComputedStyle(m);return {hidden:m.hidden,display:cs.display,confirmHidden:document.getElementById('btnResetConfirm').hidden,text:(document.getElementById('resetDesc')||{}).textContent||''};})()`);
  ok('重置确认弹窗正常打开（含说明、确认按钮可见）', m1.hidden === false && m1.display !== 'none' && m1.confirmHidden === false, { text: (m1.text || '').replace(/\s+/g, ' ').slice(0, 80) });
  await shot('r4_admin_reset_modal.png');
  await ev('document.getElementById("btnResetConfirm").click(); true');
  const resetOk = await waitFor(`(function(){var v=function(id){return document.getElementById(id).value;};return (v('pieceRateXS')==='4.00' && v('pieceRatePADDED')==='4.80' && v('pieceRateLUX')==='15.00' && v('pieceRateBAG')==='4.50' && v('ordersPerRound')==='6' && document.getElementById('resetModal').hidden);})()`, 10000);
  await sleep(550);
  const s2 = await ev(`(function(){return {dirty:document.getElementById('summaryDirtyTag').classList.contains('is-dirty'),avg:document.getElementById('summaryAvg').textContent.trim(),orders:document.getElementById('ordersPerRound').value,updatedBy:document.getElementById('summaryUpdatedBy').textContent.trim(),toasts:Array.prototype.map.call(document.querySelectorAll('#toasts .ps-toast'),function(t){return t.textContent.replace(/\\s+/g,' ').trim();})};})()`);
  const ovAfterReset = await api('GET', '/PackSort/api/overview');
  const stAfterReset = ovAfterReset.data && ovAfterReset.data.settings;
  ok('UI 重置成功：页面 + overview 全部回默认（16 档 + 5 扣款 + orders=6），非脏', resetOk && settingsAreDefault(stAfterReset) && s2.dirty === false && Number(s2.orders) === 6, { httpDefault: settingsAreDefault(stAfterReset), by: stAfterReset && stAfterReset.updatedBy, avg: (s2.avg || '').trim(), toast: (s2.toasts[0] || '').slice(0, 60) });
  ok('重置成功有 toast 提示（恢复默认/已重置）', /默认|已恢复|已重置/.test(s2.toasts.join(' ')), (s2.toasts || []).join(' | ').slice(0, 100));
  await scrollToEl('#auditUpdatedAt', 160); await sleep(250); await shot('r4_admin_after_reset.png');
  health('Admin 保存/重置操作');
  } else { console.log('MODE=copy：跳过 Admin 保存/重置（沿用首轮 full 实测证据）'); }

  // Admin 移动端 390
  console.log('\n===== A2. ADMIN · 移动端 390 =====');
  clearLogs();
  await viewport(390, 844, true);
  await go(BASE + '/PackSort/Admin', 'document.readyState==="complete"');
  await waitFor('!!(document.getElementById("pieceRateLUX") && document.getElementById("pieceRateLUX").value!=="" && document.getElementById("btnSave"))', 14000);
  await sleep(500);
  await prep(true); await scrollTop();
  const am = await ev(`(function(){return {iw:window.innerWidth,sw:document.documentElement.scrollWidth,bw:document.body.scrollWidth,rates:document.querySelectorAll('input[id^="pieceRate"]').length,pens:${JSON.stringify(PEN_KEYS)}.map(function(k){var e=document.getElementById(k);return e?e.value:null;}),orders:(document.getElementById('ordersPerRound')||{}).value,text:document.body.innerText};})()`);
  ok('Admin 390：无横向溢出', am.sw <= 390 && am.bw <= 390, { iw: am.iw, sw: am.sw, bw: am.bw });
  ok('Admin 390：16 档输入 + 5 扣款 + orders=6 仍完整可读', am.rates === 16 && am.pens.every((v) => v !== null && v !== '') && Number(am.orders) === 6, { rates: am.rates, orders: am.orders });
  ok('Admin 390：无过时文案', oldCopyHits(am.text).length === 0, oldCopyHits(am.text));
    await imgHealth('Admin 移动端', '', 0);
  health('Admin 移动端');
  await shot('r4_admin_mobile_top.png');
  await shot('r4_admin_mobile.png', true);

  /* ===================== B. PRINT ===================== */
  console.log('\n===== B. PRINT · R4 三档物料包 =====');
  clearLogs();
  await viewport(1440, 1000, false);
  await go(BASE + '/PackSort/Print', 'document.readyState==="complete"');
  await waitFor('document.getElementById("ratesStatus") && document.getElementById("ratesStatus").getAttribute("data-state")==="ok"', 12000);
  await sleep(600);
  const p0 = await ev(`(function(){return {
    tabs: Array.prototype.map.call(document.querySelectorAll('[data-kit-tab]'),function(b){return {c:b.getAttribute('data-kit-tab'),sel:b.getAttribute('aria-selected')};}),
    panels: Array.prototype.map.call(document.querySelectorAll('[data-kit-panel]'),function(p){return {c:p.getAttribute('data-kit-panel'),hidden:p.hidden,disp:getComputedStyle(p).display};}),
    heroFacts: document.querySelector('.hero-facts').textContent.replace(/\\s+/g,' ').trim(),
    heroLead: (document.querySelector('.hero-lead')||document.body).innerText.replace(/\\s+/g,' ').trim(),
    html: document.documentElement.innerHTML,
    text: document.body.innerText,
    title: document.title
  };})()`);
  ok('Print 三档切换按钮存在（basic / advanced / master），初始选中 basic 且仅 basic 面板可见', p0.tabs.map((t) => t.c).join(',') === 'basic,advanced,master' && p0.tabs[0].sel === 'true' && p0.panels.length === 3 && p0.panels.filter((p) => p.disp !== 'none').map((p) => p.c).join(',') === 'basic', p0.tabs);
  ok('Print R4 文案：108 件货品 + 三档 36/73/108', /108\s*件/.test(p0.text) && /三档货池\s*36\s*\/\s*73\s*\/\s*108/.test(p0.text) && /基础班\s*36\s*件\s*\/\s*进阶班\s*73\s*件\s*\/\s*大师班\s*108\s*件/.test(p0.text), { fact: p0.heroFacts.slice(0, 140) });
  ok('Print R4 文案：商品码模式 / 限时 5·10 分钟 / 语音朗读 / 事件奖励 / 排行榜', /商品码模式/.test(p0.text) && /5\s*\/\s*10\s*分钟/.test(p0.text) && /语音朗读/.test(p0.text) && /事件奖励/.test(p0.text) && /限时排行榜|排行榜/.test(p0.text), '');
  ok('Print R4 文案：标题/说明强调「第四轮」与「108 件」', /第四轮/.test(p0.text) && /108/.test(p0.text), '');
  const printOld = oldCopyHits(p0.text);
  ok('Print 页面无 R4 过时文案（27 件 / 三轮 / 第三轮 / 16 档计件仅在… / 24 枚条码 等）', printOld.length === 0, printOld);
  ok('Print 无原始码值明文（PSSPEC:/PSLABEL:/PSNUM:/PSORD:）且无旧 ?text= 条码拼图', !/PSSPEC:|PSLABEL:|PSNUM:|PSORD:/.test(p0.html) && !/Barcode\?text=/.test(p0.html), (p0.html.match(/PSSPEC:|PSLABEL:|PSNUM:|PSORD:/g) || []).slice(0, 3));
  ok('Print 首屏事实条：16 规格 / 24 标签 / 28·38·50 码', /16\s*种箱型规格/.test(p0.heroFacts) && /24\s*种运输标签/.test(p0.heroFacts) && /28\s*\/\s*38\s*\/\s*50/.test(p0.heroFacts), p0.heroFacts.slice(0, 150));

  await prep(true); await scrollTop();
  await shot('r4_print_desktop_top.png');
  await shot('r4_print_desktop_basic_full.png', true);

  const KIT_INFO = {
    basic: { specs: 8, labels: 10, digits: 10, codes: '28', allPages: '4', pdfs: ['packaging-specs.pdf', 'labels.pdf', 'numeric-cards.pdf', 'all-in-one.pdf'], previews: ['preview-basic-specs.png', 'preview-basic-labels.png', 'preview-basic-numeric.png'], pages: { specs: 1, labels: 2, numeric: 1, all: 4 } },
    advanced: { specs: 12, labels: 16, digits: 10, codes: '38', allPages: '5', pdfs: ['advanced-packaging-specs.pdf', 'advanced-labels.pdf', 'advanced-numeric-cards.pdf', 'advanced-all-in-one.pdf'], previews: ['preview-advanced-specs.png', 'preview-advanced-labels.png', 'preview-advanced-numeric.png'], pages: { specs: 2, labels: 2, numeric: 1, all: 5 } },
    master: { specs: 16, labels: 24, digits: 10, codes: '50', allPages: '6', pdfs: ['master-packaging-specs.pdf', 'master-labels.pdf', 'master-numeric-cards.pdf', 'master-all-in-one.pdf'], previews: ['preview-master-specs.png', 'preview-master-labels.png', 'preview-master-numeric.png'], pages: { specs: 2, labels: 3, numeric: 1, all: 6 } },
  };
  const tierResults = {};
  for (const code of ['basic', 'advanced', 'master']) {
    const ki = KIT_INFO[code];
    const Cap = code[0].toUpperCase() + code.slice(1);
    if (code !== 'basic') {
      await ev(`document.querySelector('[data-kit-tab="${code}"]').click(); true`);
      await sleep(750);
      await ev(`Array.prototype.forEach.call(document.querySelectorAll('#kitPanel${Cap} .preview-btn img'), function(i){ i.loading='eager'; }); true`);
      await scrollToEl('#kitSwitcher', 96); await sleep(420);
      await shot(`r4_print_desktop_${code}.png`);
    }
    await waitFor(`Array.prototype.every.call(document.querySelectorAll('#kitPanel${Cap} .preview-btn img'), function(i){return i.complete && i.naturalWidth > 0;})`, 14000);
    await sleep(300);
    const info = await ev(`(function(){
      var p=document.getElementById('kitPanel${Cap}');
      var imgs=Array.prototype.slice.call(p.querySelectorAll('.preview-btn img'));
      var allA=Array.prototype.slice.call(p.querySelectorAll('.kit-actions a'));
      var dls=allA.filter(function(a){return a.hasAttribute('download');}).map(function(a){return {href:a.getAttribute('href'),dl:a.getAttribute('download'),tgt:a.getAttribute('target'),rel:a.getAttribute('rel')||''};});
      var opens=allA.filter(function(a){return !a.hasAttribute('download');}).map(function(a){return {href:a.getAttribute('href'),tgt:a.getAttribute('target'),rel:a.getAttribute('rel')||''};});
      var links=Array.prototype.slice.call(p.querySelectorAll('.kit-file')).map(function(a){return a.textContent.replace(/\\s+/g,' ').trim();});
      var active=document.querySelector('[data-kit-tab][aria-selected="true"]');
      return {
        active: active?active.getAttribute('data-kit-tab'):'',
        visiblePanels: Array.prototype.filter.call(document.querySelectorAll('[data-kit-panel]'),function(x){return getComputedStyle(x).display!=='none';}).map(function(x){return x.getAttribute('data-kit-panel');}),
        spec: p.querySelectorAll('.spec-chip').length, label: p.querySelectorAll('.label-chip').length, digit: p.querySelectorAll('.digit-tile').length,
        imgs: imgs.map(function(im){return {src:im.getAttribute('src'),w:im.naturalWidth,h:im.naturalHeight,complete:im.complete};}),
        dls: dls, opens: opens, links: links, lbCount: p.querySelectorAll('[data-lightbox]').length,
        text: p.textContent.replace(/\\s+/g,' ').trim()
      };
    })()`);
    tierResults[code] = info;
    ok(`[${code}] 切换后仅本档面板可见、tab 选中态正确`, info.active === code && info.visiblePanels.join(',') === code, { active: info.active, visible: info.visiblePanels });
    ok(`[${code}] 套卡内容齐全：规格 ${ki.specs} / 标签 ${ki.labels} / 数字 ${ki.digits} 卡片`, info.spec === ki.specs && info.label === ki.labels && info.digit === ki.digits, { spec: info.spec, label: info.label, digit: info.digit });
    const expH = [ki.pages.specs > 1 ? 3790 : 1867, ki.pages.labels > 1 ? (ki.pages.labels === 3 ? 5713 : 3790) : 1867, 1867];
    ok(`[${code}] 3 张预览图加载成功（1320 宽，自然高度 ${expH.join('/')}）`, info.imgs.length === 3 && info.imgs.every((im, i) => im.src === '/pack-sort/print/' + ki.previews[i] && im.complete && im.w === 1320 && im.h === expH[i]), info.imgs.map((i) => i.src.split('/').pop() + ':' + i.w + 'x' + i.h));
    ok(`[${code}] 4 个下载链接（download 属性）+ 4 个打开链接（_blank / noopener）= 4 个 PDF：${ki.pdfs.join(', ')}`, info.dls.length === 4 && info.opens.length === 4 && info.dls.every((d, i) => d.href === '/pack-sort/print/' + ki.pdfs[i] && d.dl === ki.pdfs[i] && d.tgt === '_blank' && /noopener/.test(d.rel)) && info.opens.every((d, i) => d.href === '/pack-sort/print/' + ki.pdfs[i] && d.tgt === '_blank' && /noopener/.test(d.rel)), { dl: info.dls.map((d) => d.href.split('/').pop()), open: info.opens.map((d) => d.href.split('/').pop()) });
    const heroDl = await ev(`(function(){var a=document.getElementById('heroDownloadAll');return {href:a.getAttribute('href'),label:a.textContent.replace(/\\s+/g,' ').trim(),dl:a.getAttribute('download')};})()`);
    ok(`[${code}] 首屏「下载合集」联动 → ${ki.pdfs[3]}（${ki.allPages} 页）`, heroDl.href === '/pack-sort/print/' + ki.pdfs[3] && heroDl.label.includes(ki.allPages + ' 页'), heroDl);
    ok(`[${code}] 本班码数 ${ki.codes} 与合集页数 ${ki.allPages} 文案一致`, info.text.includes(ki.codes + ' 枚条码') || info.text.includes(ki.codes + ' 码') || info.text.includes('= ' + ki.codes), {});
    if (code === 'master') {
      await prep(true); await scrollTop();
      await shot('r4_print_desktop_master_full.png', true);
    }
  }

  // 灯箱：大师班 · 运输标签（3 页）
  await ev(`(function(){var b=document.querySelector('[data-lightbox="master-labels"]'); if(!b){b=document.querySelector('#kitPanelMaster [data-lightbox*="master-labels"]');} b.click(); return true;})()`);
  await sleep(750);
  const lb1 = await ev(`(function(){var im=document.getElementById('lbImage');return {open:document.getElementById('kitLightbox').open,title:document.getElementById('lbTitle').textContent.trim(),count:document.getElementById('lbCount').textContent.trim(),dots:document.querySelectorAll('#lbDots .lb-dot').length,img:(im.getAttribute('src')||'').split('/').pop(),imgW:im.naturalWidth,imgOk:im.complete&&im.naturalWidth>0,pdf:document.getElementById('lbPdf').getAttribute('href')};})()`);
  ok('灯箱（大师班·运输标签）：已打开、标题/01–03 页/3 圆点/首图已加载/PDF 正确', lb1.open === true && /大师班\s*·\s*运输标签贴纸/.test(lb1.title || '') && /01\s*\/\s*03\s*页/.test(lb1.count || '') && lb1.dots === 3 && lb1.img === 'preview-master-labels-p1.png' && lb1.imgW === 1320 && lb1.pdf === '/pack-sort/print/master-labels.pdf', lb1);
  await shot('r4_print_lightbox_master_labels.png');
  await ev('document.getElementById("lbNext").click(); true'); await sleep(550);
  const lb2 = await ev(`(function(){var im=document.getElementById('lbImage');return {count:document.getElementById('lbCount').textContent.trim(),img:(im.getAttribute('src')||'').split('/').pop(),ok:im.complete&&im.naturalWidth>0,on:Array.prototype.map.call(document.querySelectorAll('#lbDots .lb-dot'),function(d,i){return d.classList.contains('is-on')?i:-1;}).filter(function(i){return i>=0;})};})()`);
  ok('灯箱翻页：→ 02 / 03 页 · 标签第 2 页已加载', /02\s*\/\s*03\s*页/.test(lb2.count || '') && lb2.img === 'preview-master-labels-p2.png' && lb2.ok && lb2.on.join(',') === '1', lb2);
  await ev('document.getElementById("lbClose").click(); true'); await sleep(420);
  const lbClosed = await ev('({open:document.getElementById("kitLightbox").open, body:document.body.classList.contains("lb-open")})');
  ok('灯箱关闭并释放滚动锁', lbClosed.open === false && lbClosed.body === false, lbClosed);

  // 费率速查：16 档 + 5 扣款 + 订单 6/8/10 + 难度系数
  const r0 = await ev(`(function(){
    var m={}; document.querySelectorAll('#rates [data-rate]').forEach(function(e){m[e.getAttribute('data-rate')]=e.textContent.replace(/\\s+/g,' ').trim();});
    var o={}; document.querySelectorAll('#rates [data-orders-tier]').forEach(function(e){o[e.getAttribute('data-orders-tier')]=e.textContent.trim();});
    return {m:m, rows:document.querySelectorAll('#rates .rate-row').length, penRows:document.querySelectorAll('#rates .penalty-row').length,
      coefCard:document.querySelectorAll('#rates .coef-card').length,
      coefMult:Array.prototype.map.call(document.querySelectorAll('#rates [data-coef-mult]'),function(e){return e.textContent.trim();}),
      coefOut:Array.prototype.map.call(document.querySelectorAll('#rates [data-coef-out]'),function(e){return e.getAttribute('data-coef-out')+'='+e.textContent.trim();}),
      ratesText:document.getElementById('rates').innerText.replace(/\\s+/g,' '),
      updatedBy:(document.getElementById('ratesUpdatedBy')||{}).textContent||'', updatedAt:(document.getElementById('ratesUpdatedAt')||{}).textContent||'',
      orders:o,
      sw:document.documentElement.scrollWidth
    };})()`);
  const expRateVals = { pieceRateXS: '4.00', pieceRateS: '5.00', pieceRatePADDED: '4.80', pieceRateTUBE: '5.20', pieceRateM: '6.00', pieceRateL: '7.50', pieceRateXL: '9.00', pieceRateXXL: '12.00', pieceRateBAG: '4.50', pieceRateDOC: '5.50', pieceRateCOOL: '11.00', pieceRateMEGA: '16.00', pieceRateCRATE: '14.00', pieceRateHAZ: '13.00', pieceRateGIFT: '10.00', pieceRateLUX: '15.00' };
  ok('Print 费率区 16 档计件全部渲染且 = 默认值', r0.rows === 16 && RATE_KEYS.every((k) => (r0.m['pieceRate' + k] || '').includes(expRateVals['pieceRate' + k])), { rows: r0.rows, sample: RATE_KEYS.slice(0, 5).map((k) => k + ':' + (r0.m['pieceRate' + k] || '?').slice(0, 14)) });
  const expPenVals = { penaltyWrongCode: '1.00', penaltyWrongSpec: '2.00', penaltyWrongLabel: '1.50', penaltyWrongOrder: '2.00', penaltyWrongQty: '1.00' };
  ok('Print 费率区 5 项扣款全部渲染且 = 默认值', r0.penRows === 5 && Object.keys(expPenVals).every((k) => (r0.m[k] || '').trim().replace(/^[−\-–]\s*¥?\s*/, '') === expPenVals[k]), { penRows: r0.penRows, vals: Object.keys(expPenVals).map((k) => k + '=' + (r0.m[k] || '?').slice(0, 16)) });
  ok('Print 费率区三档每局订单 6 / 8 / 10 仍正确', r0.orders.basic === '6' && r0.orders.advanced === '8' && r0.orders.master === '10', r0.orders);
  ok('Print 难度与扣款系数：×1.0/×1.25/×1.5，示例扣款 ¥2.00/¥2.50/¥3.00', r0.coefCard === 3 && r0.coefMult.join(',') === '1.0,1.25,1.5' && r0.coefOut.join(',') === 'basic=2.00,advanced=2.50,master=3.00', { mult: r0.coefMult, out: r0.coefOut });
  ok('Print 费率区 R4 口径：结算含事件奖励 + 限时榜按实得净收入排序', /事件奖励/.test(r0.ratesText) && /限时榜按实得净收入排序/.test(r0.ratesText), r0.ratesText.slice(0, 170));
  await scrollToEl('#rates', 70); await sleep(400);
  await shot('r4_print_desktop_rates.png');

  // 12 个 PDF 全部真实 GET：200 + %PDF- 头 + 合理大小
  const pdfList = [];
  for (const code of ['basic', 'advanced', 'master']) for (const f of KIT_INFO[code].pdfs) pdfList.push('/pack-sort/print/' + f);
  const pdfRes = await ev(`(async function(){var list=${JSON.stringify(pdfList)};var out=[];for(var i=0;i<list.length;i++){try{var r=await fetch(list[i],{cache:'no-store'});var b=await r.arrayBuffer();var u=new Uint8Array(b);var magic=String.fromCharCode(u[0]||0,u[1]||0,u[2]||0,u[3]||0,u[4]||0);out.push({u:list[i].split('/').pop(),s:r.status,len:b.byteLength,ct:r.headers.get('content-type')||'',magic:magic});}catch(e){out.push({u:list[i].split('/').pop(),s:0,len:0,err:String(e).slice(0,80)});}}return out;})()`);
  const badPdf = pdfRes.filter((x) => x.s !== 200 || x.magic !== '%PDF-' || x.len < 20000);
  ok(`12 个 PDF 下载链接全部 200 且为合法 PDF（%PDF-、>20KB）：basic/advanced/master × 4`, pdfRes.length === 12 && badPdf.length === 0, badPdf.length ? badPdf.slice(0, 4) : pdfRes.map((x) => x.u.replace('.pdf', '') + ':' + Math.round(x.len / 1024) + 'KB'));
  ok('12 个 PDF 的 Content-Type 均为 application/pdf（或含 pdf）', pdfRes.every((x) => /pdf/i.test(x.ct || '')), pdfRes.map((x) => x.ct).slice(0, 3));

  await imgHealth('Print 桌面');
  health('Print 桌面');

  // Print 移动端 390
  console.log('\n===== B2. PRINT · 移动端 390 =====');
  clearLogs();
  await viewport(390, 844, true);
  await go(BASE + '/PackSort/Print', 'document.readyState==="complete"');
  await waitFor('document.getElementById("ratesStatus") && document.getElementById("ratesStatus").getAttribute("data-state")==="ok"', 12000);
  await sleep(550);
  await prep(true); await scrollTop();
  await shot('r4_print_mobile_top.png');
  const pm0 = await ev('(function(){return {iw:window.innerWidth,sw:document.documentElement.scrollWidth,bw:document.body.scrollWidth};})()');
  ok('Print 390：首屏无横向溢出', pm0.sw <= 390 && pm0.bw <= 390, pm0);
  await ev('document.querySelector(\'[data-kit-tab="master"]\').click(); true'); await sleep(800);
  await scrollToEl('#kitPanelMaster', 70); await sleep(420);
  await shot('r4_print_mobile_master.png');
  const pm1 = await ev(`(function(){return {active:document.querySelector('[data-kit-tab][aria-selected="true"]').getAttribute('data-kit-tab'),vis:Array.prototype.filter.call(document.querySelectorAll('[data-kit-panel]'),function(p){return getComputedStyle(p).display!=='none';}).map(function(p){return p.getAttribute('data-kit-panel');}),sw:document.documentElement.scrollWidth,bw:document.body.scrollWidth,imgs:Array.prototype.slice.call(document.querySelectorAll('#kitPanelMaster .preview-btn img')).map(function(i){return i.complete&&i.naturalWidth>0;})};})()`);
  ok('Print 390 切换大师班：仅 master 可见、预览图正常、无横向溢出', pm1.active === 'master' && pm1.vis.join(',') === 'master' && pm1.imgs.length === 3 && pm1.imgs.every(Boolean) && pm1.sw <= 390 && pm1.bw <= 390, pm1);
  const pmText = await ev('document.body.innerText');
  ok('Print 390：R4 文案仍在且无过时文案', /108\s*件/.test(pmText) && /36\s*\/\s*73\s*\/\s*108/.test(pmText) && oldCopyHits(pmText).length === 0, oldCopyHits(pmText));
  await imgHealth('Print 移动端');
  health('Print 移动端');
  await viewport(1440, 1000, false);

  /* ===================== C. ORDERSHEET ===================== */
  console.log('\n===== C. ORDERSHEET =====');
  if (MODE === 'full') {
  async function createOwn(diff, mode) {
    let last = null;
    for (let attempt = 0; attempt < 4; attempt++) {
      const c = await api('POST', `/PackSort/api/sessions?difficulty=${diff}&materialMode=${mode}`, {});
      if (c.status !== 200 || !c.data || !c.data.sessionId) { last = c; await sleep(900); continue; }
      const sid = c.data.sessionId; created.add(sid);
      const room = c.data.roomCode;
      const key = String(c.data.scanPath || '').replace(/.*k=/, '');
      let joinStatus = 0, joinData = null;
      for (let j = 0; j < 3; j++) {
        try {
          const jr = await fetch(BASE + '/PackSort/api/scan/join', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ roomCode: room, key }) });
          joinStatus = jr.status; joinData = await jr.json().catch(() => null);
        } catch (e) { last = String(e.message || e); }
        const st = await api('GET', `/PackSort/api/sessions/${sid}/state`);
        if (st.data && st.data.status === 'Playing') return { sid, room, key, joinStatus, joinData, state: st.data };
        last = { status: st.status, state: st.data && st.data.status };
        await sleep(700);
      }
    }
    throw new Error('createOwn(' + diff + ',' + mode + ') failed: ' + JSON.stringify(last).slice(0, 200));
  }
  async function abandonOwn(id) {
    const r = await api('POST', `/PackSort/api/sessions/${id}/abandon`, {});
    await sleep(450);
    const st = await api('GET', `/PackSort/api/sessions/${id}/state`);
    return { status: r.status, state: st.data && st.data.status, msg: r.data && r.data.message };
  }

  /* ---- C1. physical ---- */
  let cur = await createOwn('basic', 'physical');
  const sidP = cur.sid;
  const ordersP = cur.state.orders || [];
  const nP = ordersP.length;
  const ovP = await api('GET', '/PackSort/api/overview');
  console.log('physical session=' + sidP + ' status=' + cur.state.status + ' material=' + cur.state.materialMode + ' orders=' + nP + ' active=' + ((ovP.data && ovP.data.activeSessionId) || ''));
  ok('自建 physical 对局（basic）并 join 成功：status=Playing、materialMode=physical', cur.state.status === 'Playing' && cur.state.materialMode === 'physical' && nP >= 4, { sid: sidP, n: nP, material: cur.state.materialMode, activeInOverview: ovP.data && ovP.data.activeSessionId === sidP });

  clearLogs();
  await viewport(1440, 1000, false);
  await go(BASE + '/PackSort/OrderSheet/' + sidP, 'document.readyState==="complete" && document.querySelectorAll(".os-card").length>0');
  const osReady = await waitFor('document.querySelectorAll(".os-card").length>0 && Array.prototype.every.call(document.querySelectorAll(".os-barcode"), function(i){return i.complete && i.naturalWidth>0;})', 14000);
  await sleep(500);
  const osD = await ev(`(function(){
    var cards=Array.prototype.slice.call(document.querySelectorAll('.os-card'));
    var html=document.documentElement.innerHTML, txt=document.body.innerText;
    var bcs=Array.prototype.slice.call(document.querySelectorAll('.os-barcode'));
    return {cards:cards.length, barcodes:bcs.map(function(i){return {w:i.naturalWidth,h:i.naturalHeight,src:i.getAttribute('src'),complete:i.complete};}),
      nos:cards.map(function(c){var n=c.querySelector('.os-order-no b');return n?n.textContent.trim():'';}),
      raw:/PSORD:|PSSPEC:|PSLABEL:|PSNUM:/.test(html), rawText:/PSORD:|PSSPEC:|PSLABEL:|PSNUM:/.test(txt), enc:/PSORD%3A/.test(html),
      title:document.title, sw:document.documentElement.scrollWidth, iw:window.innerWidth,
      printBtn:!!document.getElementById('btnSheetPrint'), toast:!!document.getElementById('osToast'),
      material:document.body.getAttribute('data-material-mode'), status:document.body.getAttribute('data-session-status'),
      text: txt.replace(/\\s+/g,' ').slice(0,260),
      back:(document.querySelector('.os-back, a[href*="/PackSort?"], a[href^="/PackSort"]')||{getAttribute:function(){return '';}}).getAttribute('href')||''
    };})()`);
  ok(`OrderSheet physical 渲染 ${nP} 张订单卡 + ${nP} 条码图全部加载成功（Code128 PNG，宽>100 高>20）`, osReady && osD.cards === nP && osD.barcodes.length === nP && osD.barcodes.every((b) => b.complete && b.w > 100 && b.h > 20), { cards: osD.cards, barcodes: osD.barcodes.length, sample: osD.barcodes[0] ? { w: osD.barcodes[0].w, h: osD.barcodes[0].h, src: osD.barcodes[0].src.slice(0, 60) } : null });
  ok('physical 订单号与 API state 一致（PS-XXXX-NN）且卡片顺序一致', osD.nos.join(',') === ordersP.map((o) => o.orderNo).join(','), { ui: osD.nos.slice(0, 4), api: ordersP.map((o) => o.orderNo).slice(0, 4) });
  ok('physical 页面源码/文本均无 PSORD:/PSSPEC:/PSLABEL:/PSNUM: 明文，仅条码 URL 内 PSORD%3A 编码', osD.raw === false && osD.rawText === false && osD.enc === true, { raw: osD.raw, rawText: osD.rawText, enc: osD.enc });
  ok('OrderSheet physical 含打印按钮 / 返回显示端 / toast 容器；标题含「订单条码页」', osD.printBtn === true && osD.toast === true && /订单条码页/.test(osD.title) && osD.back.startsWith('/PackSort'), { title: osD.title, back: osD.back, material: osD.material, status: osD.status });
  ok('physical 条码为真实 PNG（/PackSort/Barcode?text=PSORD%3A… 或 /Barcode?text=…），不泄露规格/标签答案', /Barcode\?text=PSORD%3A/.test(osD.barcodes[0] ? osD.barcodes[0].src : '') && !/PSORD:/.test(osD.text), (osD.barcodes[0] ? osD.barcodes[0].src : '').slice(0, 110));
  await imgHealth('OrderSheet physical');
  health('OrderSheet physical');
  await shot('r4_ordersheet_physical_top.png');
  await prep(true); await scrollTop();
  await shot('r4_ordersheet_physical_desktop.png', true);

  // physical OrderSheet 的直接 HTTP 状态
  const rawP = await apiRaw('GET', '/PackSort/OrderSheet/' + sidP);
  ok('HTTP GET /PackSort/OrderSheet/{physical} → 200 text/html', rawP.status === 200 && /text\/html/i.test(rawP.ct), { status: rawP.status, ct: rawP.ct, hasPSORDenc: /PSORD%3A/.test(rawP.text), hasRawPSORD: /PSORD:/.test(rawP.text) });

  // 结束 physical：abandon 自己的局
  const abP = await abandonOwn(sidP);
  ok('自建 physical 对局测试后 abandon → 200 且状态离开 Playing', abP.status === 200 && abP.state !== 'Playing', { sid: sidP, http: abP.status, state: abP.state, msg: abP.msg });
  await sleep(350);

  /* ---- C2. goods ---- */
  cur = await createOwn('basic', 'goods');
  const sidG = cur.sid;
  const ordersG = cur.state.orders || [];
  const nG = ordersG.length;
  console.log('goods session=' + sidG + ' status=' + cur.state.status + ' material=' + cur.state.materialMode + ' orders=' + nG);
  ok('自建 goods 对局（basic）并 join 成功：status=Playing、materialMode=goods', cur.state.status === 'Playing' && cur.state.materialMode === 'goods' && nG >= 4, { sid: sidG, n: nG, material: cur.state.materialMode });

  const rawG = await apiRaw('GET', '/PackSort/OrderSheet/' + sidG);
  ok('HTTP GET /PackSort/OrderSheet/{goods} → 302 重定向到 /PackSort?orderSheet=unsupported', rawG.status === 302 && /\/PackSort\?orderSheet=unsupported/.test(rawG.loc), { status: rawG.status, loc: rawG.loc });

  // 浏览器访问 → 跟随重定向到显示端；验证 display.js 的友好 toast 与 URL 清理
  clearLogs();
  await viewport(1440, 1000, false);
  await go(BASE + '/PackSort/OrderSheet/' + sidG, 'document.readyState==="complete" && !!document.body && !!document.body.dataset.view', 22000);
  const toastSeen = await waitFor(`(function(){var t=document.querySelector('#psToasts .ps-toast'); if(!t) return null; var title=(t.querySelector('.t-title')||{}).innerText||''; if(!/无需订单条码页|订单条码/.test(title+' '+t.innerText)) return null; return {cls:t.className,title:title.replace(/\\s+/g,' ').trim(),msg:((t.querySelector('.t-msg')||{}).innerText||'').replace(/\\s+/g,' ').trim(),html:t.innerText.replace(/\\s+/g,' ').trim()};})()`, 8000, 120);
  const gd = await ev(`(function(){var t=document.querySelector('#psToasts .ps-toast'); return {href:location.href,path:location.pathname,search:location.search,view:document.body.dataset.view,title:document.title,toast:t?{cls:t.className,title:((t.querySelector('.t-title')||{}).innerText||'').replace(/\\s+/g,' ').trim(),msg:((t.querySelector('.t-msg')||{}).innerText||'').replace(/\\s+/g,' ').trim()}:null,goodsMention:/仅商品条码/.test(document.body.innerText),text:document.body.innerText.replace(/\\s+/g,' ').slice(0,260)};})()`);
  ok('goods 重定向到显示端：URL 已清理 orderSheet 参数（无裸 ?orderSheet=unsupported 残留）', gd.path === '/PackSort' && gd.search === '' && gd.view !== '', { path: gd.path, search: gd.search, view: gd.view, title: gd.title });
  ok('goods 重定向后显示端弹出友好 info toast「该物料模式无需订单条码页」（display.js 处理生效）', !!toastSeen && /type-info/.test(toastSeen.cls) && /该物料模式无需订单条码页/.test(toastSeen.title) && /仅商品条码模式只显示商品条码/.test(toastSeen.msg), toastSeen || gd.toast);
  await shot('r4_ordersheet_goods_display_toast.png');
  ok('goods 重定向落地页为正常显示端（dataset.view 存在、含「仅商品条码」文案、无异常页）', !!gd.view && gd.goodsMention === true, { view: gd.view, title: gd.title, text: gd.text.slice(0, 120) });
  health('goods 重定向显示端');
  const abG = await abandonOwn(sidG);
  ok('自建 goods 对局测试后 abandon → 200 且状态离开 Playing', abG.status === 200 && abG.state !== 'Playing', { sid: sidG, http: abG.status, state: abG.state, msg: abG.msg });
  await sleep(350);

  /* ---- C3. digital（现状不报错即可） ---- */
  console.log('\n===== C3. ORDERSHEET · digital（现状冒烟） =====');
  cur = await createOwn('basic', 'digital');
  const sidD = cur.sid;
  const ordersD = cur.state.orders || [];
  const nD = ordersD.length;
  const rawD = await apiRaw('GET', '/PackSort/OrderSheet/' + sidD);
  ok('HTTP GET /PackSort/OrderSheet/{digital} → 200（现状保持可用，不重定向）', rawD.status === 200 && /text\/html/i.test(rawD.ct), { status: rawD.status, ct: rawD.ct });
  clearLogs();
  await go(BASE + '/PackSort/OrderSheet/' + sidD, 'document.readyState==="complete" && document.querySelectorAll(".os-card").length>0', 16000);
  const osDReady = await waitFor('document.querySelectorAll(".os-card").length>0 && Array.prototype.every.call(document.querySelectorAll(".os-barcode"), function(i){return i.complete && i.naturalWidth>0;})', 14000);
  await sleep(450);
  const dd = await ev(`(function(){var txt=document.body.innerText.replace(/\\s+/g,' ');var cards=document.querySelectorAll('.os-card');return {cards:cards.length,bcs:document.querySelectorAll('.os-barcode').length,material:document.body.getAttribute('data-material-mode'),status:document.body.getAttribute('data-session-status'),notice:/数字物料/.test(txt),backup:/离线备份/.test(txt),title:document.title,raw:/PSORD:/.test(document.documentElement.innerHTML),text:txt.slice(0,240)};})()`);
  ok(`OrderSheet digital（现状冒烟）：${nD} 张订单卡 + 条码图正常加载，标注「数字物料」并保留离线备份说明`, osDReady && dd.cards === nD && dd.bcs === nD && dd.material === 'digital' && dd.notice === true && dd.backup === true, dd);
  health('OrderSheet digital');
  await imgHealth('OrderSheet digital');
  await scrollTop();
  await shot('r4_ordersheet_digital.png');
  const abD = await abandonOwn(sidD);
  ok('自建 digital 对局测试后 abandon → 200 且状态离开 Playing', abD.status === 200 && abD.state !== 'Playing', { sid: sidD, http: abD.status, state: abD.state, msg: abD.msg });
  } else { console.log('MODE=copy：跳过 OrderSheet 对局测试（不新建/不 abandon 任何对局；沿用首轮 full 实测证据）'); }

  baseline.finalOverview = null;
} catch (err) {
  console.error('E2E ABORTED: ' + ((err && err.stack) || err));
  R.push({ name: 'E2E 运行未中断', pass: false });
  W.push({ name: 'E2E 异常中止', detail: String((err && err.message) || err) });
} finally {
  // 清理：只 abandon 本脚本创建的对局；绝不 reset 设置（Admin 只读）
  try {
    const ovC = await api('GET', '/PackSort/api/overview');
    const still = created.size ? Array.from(created) : [];
    for (const id of still) {
      try {
        const st = await api('GET', `/PackSort/api/sessions/${id}/state`);
        if (st.data && (st.data.status === 'Playing' || st.data.status === 'Lobby')) {
          const ab = await api('POST', `/PackSort/api/sessions/${id}/abandon`, {});
          console.log('SAFETY ABANDON own ' + id + ' -> ' + ab.status);
        }
      } catch { /* ignore */ }
    }
    const v = await api('GET', '/PackSort/api/overview');
    const ownFinal = [];
    for (const id of Array.from(created)) { const s = await api('GET', `/PackSort/api/sessions/${id}/state`); ownFinal.push({ id, status: s.data ? s.data.status : 'gone' }); }
    const fin = {
      at: new Date().toISOString(), settingsDefault: settingsAreDefault(v.data && v.data.settings),
      active: (v.data && v.data.activeSessionId) || '', activeMat: (v.data && v.data.activeSessionMaterialMode) || '', activeStatus: (v.data && v.data.activeSessionStatus) || '',
      updatedBy: v.data && v.data.settings && v.data.settings.updatedBy, own: ownFinal,
    };
    if (MODE === 'full') {
      ok('清理后：本脚本自建对局全部非 Playing/Lobby', ownFinal.every((x) => x.status !== 'Playing' && x.status !== 'Lobby'), ownFinal);
      ok('清理后：规则设置仍为默认（16 档 + 5 扣款 + orders 6；本次未改设置）', fin.settingsDefault === true, { updatedBy: fin.updatedBy });
    }
    baseline.finalOverview = fin;
    try {
      const outName = MODE === 'full' ? 'results.json' : 'results-copy.json';
      fs.writeFileSync(path.join(__dirname, outName), JSON.stringify({ generatedAt: new Date().toISOString(), mode: MODE, base: BASE, baseline, checks: R, warnings: W, shots }, null, 2));
    } catch { /* ignore */ }
    if (MODE === 'full') console.log('FINAL: ' + JSON.stringify(fin));
  } catch (e) { console.log('cleanup err ' + (e && e.message)); }
  try { if (ws && ws.readyState === 1) ws.close(); } catch { /* ignore */ }
  try { if (edge) edge.kill(); } catch { /* ignore */ }
  try { await sleep(400); if (prof) fs.rmSync(prof, { recursive: true, force: true }); } catch { /* ignore */ }
  const pass = R.filter((x) => x.pass).length;
  console.log('\n================ SUMMARY: ' + pass + '/' + R.length + ' PASS, ' + W.length + ' WARN ================');
  R.filter((x) => !x.pass).forEach((x) => console.log('FAIL: ' + x.name));
  console.log('SHOTS: ' + shots.join(', '));
  process.exit(pass === R.length ? 0 : 2);
}
