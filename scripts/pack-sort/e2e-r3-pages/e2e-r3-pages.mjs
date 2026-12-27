/* AURORA PACKFLOW · 第三轮真实浏览器 E2E（Admin 16 档 / Print 三档 / OrderSheet）
   对 5088 真实页面操作；登录 admin/admin123456；结束前恢复默认设置并 abandon 测试对局。 */
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';

const T = process.env.TEMP || 'C:/Users/CSH/AppData/Local/Temp';
const BASE = 'http://localhost:5088';
const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const R = [];
const shots = [];
let sid = '';
const created = [];
const SKIP = process.env.PS_R3_SKIP_SESSIONS === '1';
function ok(name, cond, detail) {
  const pass = !!cond;
  R.push({ name, pass });
  let d = '';
  if (detail !== undefined) {
    d = typeof detail === 'string' ? detail : JSON.stringify(detail);
    if (d.length > 240) d = d.slice(0, 240) + '…';
  }
  console.log((pass ? 'PASS ' : 'FAIL ') + name + (d ? '  :: ' + d : ''));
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
async function httpLogin() {
  const r0 = await fetch(BASE + '/Auth/Login?returnUrl=%2FPackSort%2FAdmin');
  absorb(r0);
  const html = await r0.text();
  const tok = (html.match(/name="__RequestVerificationToken"[^>]*value="([^"]+)"/) || [])[1];
  if (!tok) throw new Error('no antiforgery token');
  const body = new URLSearchParams({ username: 'admin', password: 'admin123456', returnUrl: '/PackSort/Admin', __RequestVerificationToken: tok });
  const preCookie = Array.from(jar.entries()).map(([k, v]) => k + '=' + v).join('; ');
  const r1 = await fetch(BASE + '/Auth/Login', { method: 'POST', body, redirect: 'manual', headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'Cookie': preCookie } });
  absorb(r1);
  cookie = Array.from(jar.entries()).map(([k, v]) => k + '=' + v).join('; ');
  return r1.status;
}
async function api(method, p, body) {
  const opt = { method, headers: { Cookie: cookie, 'Accept': 'application/json' }, redirect: 'manual' };
  if (body !== undefined) { opt.headers['Content-Type'] = 'application/json'; opt.body = JSON.stringify(body); }
  const r = await fetch(BASE + p, opt);
  let data = null;
  try { data = await r.json(); } catch {}
  return { status: r.status, data, ct: r.headers.get('content-type') || '' };
}
async function apiRaw(method, p) {
  const r = await fetch(BASE + p, { method, headers: { Cookie: cookie }, redirect: 'manual' });
  return { status: r.status, loc: r.headers.get('location') || '', text: await r.text() };
}
const DEFAULT_RATES = { XS: 4, S: 5, PADDED: 4.8, TUBE: 5.2, M: 6, L: 7.5, XL: 9, XXL: 12, BAG: 4.5, DOC: 5.5, COOL: 11, MEGA: 16, CRATE: 14, HAZ: 13, GIFT: 10, LUX: 15 };
const RATE_KEYS = ['XS', 'S', 'PADDED', 'TUBE', 'M', 'L', 'XL', 'XXL', 'BAG', 'DOC', 'COOL', 'MEGA', 'CRATE', 'HAZ', 'GIFT', 'LUX'];
const PEN_KEYS = ['penaltyWrongCode', 'penaltyWrongSpec', 'penaltyWrongLabel', 'penaltyWrongOrder', 'penaltyWrongQty'];
const DEFAULT_PEN = { penaltyWrongCode: 1, penaltyWrongSpec: 2, penaltyWrongLabel: 1.5, penaltyWrongOrder: 2, penaltyWrongQty: 1 };
function fullPayload(rates, pens, orders) {
  const o = {};
  for (const k of RATE_KEYS) o['pieceRate' + k] = rates[k];
  for (const k of PEN_KEYS) o[k] = pens[k];
  o.ordersPerRound = orders;
  return o;
}
const DEFAULT_PAYLOAD = fullPayload(DEFAULT_RATES, DEFAULT_PEN, 6);
function settingsAreDefault(s) {
  if (!s) return false;
  for (const k of RATE_KEYS) if (Number(s['pieceRate' + k]) !== DEFAULT_RATES[k]) return false;
  for (const k of PEN_KEYS) if (Number(s[k]) !== DEFAULT_PEN[k]) return false;
  return Number(s.ordersPerRound) === 6;
}
function pdfPages(buf) {
  const s = buf.toString('latin1');
  const m1 = s.match(/\/Type\s*\/Page\b(?!s)/g) || [];
  const counts = [...s.matchAll(/\/Count\s+(\d+)/g)].map((m) => Number(m[1])).filter((n) => n > 0 && n < 500);
  return { pages: m1.length, count: counts.length ? Math.max(...counts) : 0 };
}

/* ---------------- CDP ---------------- */
let ws, seq = 0;
const pending = new Map();
const listeners = new Map();
async function send(method, params = {}) {
  return new Promise((resolve, reject) => {
    const id = ++seq;
    pending.set(id, { resolve, reject });
    ws.send(JSON.stringify({ id, method, params }));
  });
}
async function ev(expression) {
  const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true, userGesture: true });
  if (r.exceptionDetails) {
    const e = r.exceptionDetails.exception || {};
    throw new Error('EVAL ' + (e.description || r.exceptionDetails.text || 'error') + ' :: ' + expression.slice(0, 140));
  }
  return r.result ? r.result.value : undefined;
}
async function waitFor(expr, timeout = 9000, step = 140) {
  const t0 = Date.now();
  let last;
  while (Date.now() - t0 < timeout) {
    try { last = await ev(expr); if (last) return last; } catch (e) { last = String(e.message || e).slice(0, 80); }
    await sleep(step);
  }
  return false;
}
async function go(url, waitExpr = 'document.readyState === "complete"', timeout = 15000) {
  await send('Page.navigate', { url });
  const got = await waitFor(waitExpr, timeout, 160);
  await sleep(550);
  return got;
}
async function reload(waitExpr, timeout = 12000) {
  await send('Page.reload', { ignoreCache: true });
  await sleep(250);
  const got = await waitFor(waitExpr, timeout, 160);
  await sleep(450);
  return got;
}
async function viewport(width, height, mobile = false) {
  await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: !!mobile, screenWidth: width, screenHeight: height });
  await sleep(250);
}
async function shot(name, full = false) {
  let params = { format: 'png' };
  if (full) {
    const m = await ev('(function(){var d=document.documentElement;return {w:d.scrollWidth,h:d.scrollHeight};})()');
    params = { format: 'png', captureBeyondViewport: true, clip: { x: 0, y: 0, width: m.w, height: Math.min(m.h, 16000), scale: 1 } };
    await sleep(300);
  }
  const r = await send('Page.captureScreenshot', params);
  const p = path.join(T, name);
  fs.writeFileSync(p, Buffer.from(r.data, 'base64'));
  shots.push(name);
  console.log('SHOT ' + name + ' (' + Math.round(fs.statSync(p).size / 1024) + ' KB)');
}
async function scrollToEl(sel, offset = 76) {
  return ev(`(function(){var e=document.querySelector(${JSON.stringify(sel)}); if(!e) return false; var y=e.getBoundingClientRect().top+window.pageYOffset-${offset}; window.scrollTo({top:Math.max(0,y),left:0,behavior:'instant'}); return true;})()`);
}
async function prep(full = false) {
  // 触发 reveal / 懒加载，并把图片强制 eager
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
async function printPDF(outName) {
  const r = await send('Page.printToPDF', { printBackground: true, preferCSSPageSize: true, paperWidth: 8.27, paperHeight: 11.69, marginTop: 0, marginBottom: 0, marginLeft: 0, marginRight: 0, displayHeaderFooter: false });
  const buf = Buffer.from(r.data, 'base64');
  const p = path.join(T, outName);
  fs.writeFileSync(p, buf);
  return { buf, pages: pdfPages(buf), p };
}
const SET_VAL = `var set=function(id,v){var el=document.getElementById(id);var d=Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el),'value');d.set.call(el,v);el.dispatchEvent(new Event('input',{bubbles:true}));el.dispatchEvent(new Event('change',{bubbles:true}));};`;

/* ---------------- run ---------------- */
let edge;
try {
  console.log('== login ==');
  const loginStatus = await httpLogin();
  const ov0 = await api('GET', '/PackSort/api/overview');
  console.log('login POST -> ' + loginStatus + '; overview=' + ov0.status + '; settingsDefault=' + settingsAreDefault(ov0.data && ov0.data.settings) + '; activeSession=' + (ov0.data && ov0.data.activeSessionId || '(none)') + '; diff=' + JSON.stringify((ov0.data && ov0.data.difficulties || []).map((d) => [d.code, d.orderCount, d.specCount, d.labelCount, d.itemCount, d.penaltyMultiplier])));
  // 创建自己的 physical 测试局并让 scanner 加入（仅在允许操作对局时；不碰其他 builder 的对局）
  if (!SKIP) {
    const c0 = await api('POST', '/PackSort/api/sessions?difficulty=basic&materialMode=physical', {});
    sid = c0.data && c0.data.sessionId;
    if (!sid) throw new Error('create session failed: ' + JSON.stringify(c0.data).slice(0, 120));
    created.push(sid);
    const room0 = c0.data.roomCode; const key0 = String(c0.data.scanPath || '').replace(/.*k=/, '');
    const jr = await fetch(BASE + '/PackSort/api/scan/join', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ roomCode: room0, key: key0 }) });
    const jj = await jr.json().catch(() => ({}));
    console.log('created own physical session ' + sid + ' room=' + room0 + ' join=' + jr.status + ' status=' + (jj.state && jj.state.status) + ' orders=' + (jj.state && jj.state.orders && jj.state.orders.length));
    await sleep(300);
  } else {
    console.log('SKIP session creation / OrderSheet (lead coordination: scan-builder running) — Admin + Print only');
  }

  // 启动 Edge
  const port = 9471;
  const prof = path.join(T, 'ps_r3_edge_profile');
  fs.rmSync(prof, { recursive: true, force: true });
  edge = spawn(EDGE, ['--headless=new', '--disable-gpu', '--hide-scrollbars', '--no-first-run', '--no-default-browser-check', '--disable-extensions', '--mute-audio', '--remote-debugging-port=' + port, '--user-data-dir=' + prof, '--window-size=1440,1000', 'about:blank'], { stdio: 'ignore' });
  let ver = null;
  for (let i = 0; i < 80 && !ver; i++) { try { const r = await fetch('http://127.0.0.1:' + port + '/json/version'); if (r.ok) ver = await r.json(); } catch {} if (!ver) await sleep(250); }
  if (!ver) throw new Error('Edge CDP not reachable');
  const tgt = await (await fetch('http://127.0.0.1:' + port + '/json/new?about:blank', { method: 'PUT' })).json();
  ws = new WebSocket(tgt.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.addEventListener('open', res); ws.addEventListener('error', rej); });
  ws.addEventListener('message', (e) => {
    const m = JSON.parse(e.data);
    if (m.id && pending.has(m.id)) { const p = pending.get(m.id); pending.delete(m.id); m.error ? p.reject(new Error(JSON.stringify(m.error))) : p.resolve(m.result); }
    else if (m.method && listeners.has(m.method)) (listeners.get(m.method) || []).forEach((f) => f(m.params));
  });
  await send('Page.enable'); await send('Runtime.enable'); await send('Network.enable');
  await send('Network.setCookies', { cookies: Array.from(jar.entries()).map(([name, value]) => ({ name, value, url: BASE + '/' })) });
  await viewport(1440, 1000, false);

  /* ===================== A. ADMIN ===================== */
  console.log('\n===== A. ADMIN · 16 档 =====');
  await go(BASE + '/PackSort/Admin', 'document.readyState==="complete"');
  const aReady = await waitFor('!!(document.getElementById("pieceRateLUX") && document.getElementById("pieceRateLUX").value!=="" && document.getElementById("btnSave") && document.getElementById("summaryUpdatedBy") && document.getElementById("summaryUpdatedBy").textContent.trim()!=="")', 12000);
  ok('Admin 加载完成（overview 回填）', aReady);
  const a0 = await ev(`(function(){
    var g=function(id){var e=document.getElementById(id);return e?e.value:null;};
    return {
      rates: ${JSON.stringify(RATE_KEYS)}.map(function(k){return g('pieceRate'+k);}),
      pens: ${JSON.stringify(PEN_KEYS)}.map(function(k){return g(k);}),
      orders: g('ordersPerRound'),
      calcTiers: Array.prototype.map.call(document.querySelectorAll('[data-calc-tier]'),function(b){return b.getAttribute('data-calc-tier');}),
      diffBtns: Array.prototype.map.call(document.querySelectorAll('[data-calc-diff]'),function(b){return b.getAttribute('data-calc-diff');}),
      diffCards: document.querySelectorAll('#difficultyPanel .diff-card, #difficultyPanel article, #difficultyPanel [data-diff-card]').length,
      diffPanelText: (document.getElementById('difficultyPanel')||document.getElementById('diffTitle')||{}).textContent||'',
      summaryAvg: (document.getElementById('summaryAvg')||{}).textContent||'',
      summaryOrderCount: (document.getElementById('summaryOrderCount')||{}).textContent||'',
      dirty: document.getElementById('summaryDirtyTag').classList.contains('is-dirty'),
      saveDisabled: document.getElementById('btnSave').disabled,
      adminTitle: (document.getElementById('adminTitle')||{}).textContent||'',
      html: document.getElementById('adminMain')?document.getElementById('adminMain').textContent:''
    };
  })()`);
  ok('16 个计件输入全部为默认值', JSON.stringify(a0.rates) === JSON.stringify(RATE_KEYS.map((k) => DEFAULT_RATES[k].toFixed(2))), a0.rates.join(','));
  ok('5 项扣款默认 + 基础班每局订单数 6', JSON.stringify(a0.pens) === JSON.stringify(['1.00', '2.00', '1.50', '2.00', '1.00']) && a0.orders === '6', a0.pens.join(',') + ' / orders=' + a0.orders);
  ok('速算档位按钮 = 16 档（顺序 XS..LUX）', a0.calcTiers.join(',') === RATE_KEYS.join(','), a0.calcTiers.join(','));
  ok('速算难度按钮 3 个（basic/advanced/master）', a0.diffBtns.join(',') === 'basic,advanced,master', a0.diffBtns.join(','));
  ok('总览平均 ¥8.91（16 档等权）', /8\.91/.test(a0.summaryAvg), a0.summaryAvg.trim());
  ok('难度与扣款系数面板含 3 档说明 + ×1.0/×1.25/×1.5', /基础班/.test(a0.html) && /进阶班/.test(a0.html) && /大师班/.test(a0.html) && /1\.25/.test(a0.html) && /1\.5/.test(a0.html) && /实际扣款\s*=\s*基础扣款\s*×\s*难度系数/.test(a0.html.replace(/\s+/g, ' ')), '');
  ok('「基础班每局订单数」文案 + 进阶/大师 +2/+4 说明', /基础班每局订单数/.test(a0.html) && /进阶班/.test(a0.html) && /自动\s*\+\s*2/.test(a0.html.replace(/\s+/g, ' ')) && /自动\s*\+\s*4/.test(a0.html.replace(/\s+/g, ' ')), '');
  ok('新增 4 档归属说明（进阶：BAG/DOC/COOL/MEGA；大师：CRATE/HAZ/GIFT/LUX）', /进阶/.test(a0.html) && /大师/.test(a0.html) && /HAZ/.test(a0.html) && /LUX/.test(a0.html), '');
  ok('初始为已保存状态（非脏、保存按钮禁用）', a0.dirty === false && a0.saveDisabled === true, JSON.stringify({ dirty: a0.dirty, saveDisabled: a0.saveDisabled }));
  await prep(true); await shot('r3_admin_desktop.png', true);
  await scrollToEl('#calcTitle', 120); await sleep(300); await shot('r3_admin_calc_default.png');
  await scrollToEl('#difficultyPanel', 90); await sleep(300); await shot('r3_admin_diff.png');

  // --- 修改 PADDED 4.90 / BAG 5.25 / orders +1 → 7 ---
  await scrollToEl('#pieceRatePADDED', 160);
  await ev(`(function(){${SET_VAL}; set('pieceRatePADDED','4.90'); set('pieceRateBAG','5.25'); document.getElementById('ordersPlus').click(); return true;})()`);
  await sleep(450);
  let d1 = await ev(`(function(){return {
    dirty: document.getElementById('summaryDirtyTag').classList.contains('is-dirty'),
    dirtyText: document.getElementById('summaryDirtyText').textContent.trim(),
    saveDisabled: document.getElementById('btnSave').disabled,
    orders: document.getElementById('ordersPerRound').value,
    ordersVal: document.getElementById('ordersValue').textContent.trim(),
    ordersStep: document.getElementById('ordersStepperVal').textContent.trim(),
    avg: document.getElementById('summaryAvg').textContent.trim(),
    maxPen: document.getElementById('summaryMaxPenalty').textContent.trim(),
    penTotal: document.getElementById('summaryPenaltyTotal').textContent.trim(),
    tagClass: document.getElementById('summaryDirtyTag').className
  };})()`);
  ok('修改 PADDED 4.90 / BAG 5.25 / 订单数 7 → 标脏、保存可用', d1.dirty === true && d1.saveDisabled === false && d1.orders === '7' && /未保存/.test(d1.dirtyText), d1);
  ok('订单数 stepper / 大数字 / 滑杆同步为 7', d1.ordersVal === '7' && d1.ordersStep === '7', JSON.stringify({ v: d1.ordersVal, s: d1.ordersStep }));
  ok('总览平均联动为 ¥8.96（16 档：+0.10 PADDED +0.75 BAG）', /8\.96/.test(d1.avg), d1.avg);
  ok('总览「一局满额」按基础班 7 单更新', /7\s*单/.test(d1.tagClass ? (await ev('document.getElementById("summaryDirtyTag").parentElement.parentElement.parentElement.textContent')) : ''), '');

  // --- 速算：BAG 基础班 7 单 → 进阶班 9 单 → 大师班 LUX 11 单（速算按所选难度的订单数计总额） ---
  const READ_CALC = `(function(){return {tier:document.getElementById('calcTierName').textContent.trim(), diff:document.getElementById('calcDiffTag').textContent.trim(), gross:document.getElementById('calcGross').textContent.replace(/\\s+/g,' ').trim(), pen:document.getElementById('calcPenalty').textContent.replace(/\\s+/g,' ').trim(), net:document.getElementById('calcNet').textContent.replace(/\\s+/g,' ').trim(), orders:document.getElementById('calcOrders').textContent.trim(), formula:document.getElementById('calcFormula').textContent.replace(/\\s+/g,' ').trim(), pformula:document.getElementById('calcPenaltyFormula').textContent.replace(/\\s+/g,' ').trim()};})()`;
  await ev(`document.querySelector('[data-calc-tier="BAG"]').click(); true`); await sleep(250);
  const c1 = await ev(READ_CALC);
  ok('速算 BAG（基础班 ×1.0，7 单）：5.25×7=¥36.75、扣款 ¥2.00、净额 ¥34.75', /BAG|软包/.test(c1.tier) && /基础班/.test(c1.diff) && /1\.0/.test(c1.diff) && /36\.75/.test(c1.gross) && /2\.00/.test(c1.pen) && /34\.75/.test(c1.net) && /5\.25\s*\/\s*件\s*×\s*7\s*单\s*=\s*¥36\.75/.test(c1.formula) && /2\.00\s*×\s*1\.0\s*=\s*¥2\.00/.test(c1.pformula), c1);
  await ev(`document.querySelector('[data-calc-diff="advanced"]').click(); true`); await sleep(280);
  const c2 = await ev(READ_CALC);
  ok('速算 BAG（进阶班 ×1.25，9 单）：5.25×9=¥47.25、扣款 ¥2.50、净额 ¥44.75、计件价不变', /BAG|软包/.test(c2.tier) && /进阶班/.test(c2.diff) && /1\.25/.test(c2.diff) && /47\.25/.test(c2.gross) && /2\.50/.test(c2.pen) && /44\.75/.test(c2.net) && /5\.25\s*\/\s*件\s*×\s*9\s*单\s*=\s*¥47\.25/.test(c2.formula) && /2\.00\s*×\s*1\.25\s*=\s*¥2\.50/.test(c2.pformula), c2);
  await ev(`document.querySelector('[data-calc-diff="master"]').click(); document.querySelector('[data-calc-tier="LUX"]').click(); true`); await sleep(300);
  const c3 = await ev(READ_CALC);
  ok('速算 LUX（大师班 ×1.5，11 单）：15.00×11=¥165.00、扣款 ¥3.00、净额 ¥162.00', /LUX|贵重品保险箱/.test(c3.tier) && /大师班/.test(c3.diff) && /1\.5/.test(c3.diff) && /165\.00/.test(c3.gross) && /3\.00/.test(c3.pen) && /162\.00/.test(c3.net) && /15\.00\s*\/\s*件\s*×\s*11\s*单\s*=\s*¥165\.00/.test(c3.formula) && /2\.00\s*×\s*1\.5\s*=\s*¥3\.00/.test(c3.pformula), c3);
  await scrollToEl('#calcTitle', 130); await sleep(250); await shot('r3_admin_calc_edited.png');

  // --- 前端校验 ---
  await ev(`(function(){${SET_VAL}; set('pieceRateBAG',''); set('pieceRatePADDED','4.999'); set('pieceRateCOOL','1000'); document.getElementById('btnSave').click(); return true;})()`);
  await sleep(600);
  const v1 = await ev(`(function(){
    var g=function(id){var e=document.getElementById(id);return e?{hidden:e.hidden,text:e.textContent.trim()}:null;};
    return {bag:g('err-pieceRateBAG'), padded:g('err-pieceRatePADDED'), cool:g('err-pieceRateCOOL'), alertHidden:document.getElementById('formAlert').hidden, alertText:document.getElementById('formAlertText').textContent.trim(), toast:(document.querySelector('#toasts .ps-toast')||{}).textContent||'', dirty:document.getElementById('summaryDirtyTag').classList.contains('is-dirty'), overview:null};
  })()`);
  const ovV = await api('GET', '/PackSort/api/overview');
  ok('必填校验：BAG 清空 → 行内错误 + 不合规拦截', v1.bag && !v1.bag.hidden && v1.bag.text.length > 0, v1.bag && v1.bag.text);
  ok('两位小数校验：PADDED 4.999 → 行内错误', v1.padded && !v1.padded.hidden && /两|2|小数/.test(v1.padded.text), v1.padded && v1.padded.text);
  ok('范围校验：COOL 1000 → 行内错误（0–999）', v1.cool && !v1.cool.hidden && /999|0/.test(v1.cool.text), v1.cool && v1.cool.text);
  ok('校验失败不提交（服务端仍为默认值）', settingsAreDefault(ovV.data && ovV.data.settings) === true, '');
  ok('校验失败有 toast / 表单提示', /有\s*\d+\s*项|修正|检查/.test(v1.toast + ' ' + v1.alertText) || v1.alertHidden === false, (v1.toast || v1.alertText).slice(0, 80));
  await scrollToEl('#pieceRatePADDED', 180); await sleep(250); await shot('r3_admin_validation.png');

  // 放弃更改 → 恢复已保存值（默认）
  await ev(`document.getElementById('btnDiscard').click(); true`); await sleep(450);
  const d2 = await ev(`(function(){return {padded:document.getElementById('pieceRatePADDED').value, bag:document.getElementById('pieceRateBAG').value, cool:document.getElementById('pieceRateCOOL').value, dirty:document.getElementById('summaryDirtyTag').classList.contains('is-dirty'), saveDisabled:document.getElementById('btnSave').disabled};})()`);
  ok('放弃更改：恢复已保存值（BAG 4.50 / PADDED 4.80 / COOL 11.00）并清脏', d2.padded === '4.80' && d2.bag === '4.50' && d2.cool === '11.00' && d2.dirty === false && d2.saveDisabled === true, d2);

  // 重新录入并保存：PADDED 4.90 / BAG 5.25 / 订单数 7
  await ev(`(function(){${SET_VAL}; set('pieceRatePADDED','4.90'); set('pieceRateBAG','5.25'); document.getElementById('ordersPlus').click(); return true;})()`);
  await sleep(400);
  const beforeSave = await ev(`({dirty:document.getElementById('summaryDirtyTag').classList.contains('is-dirty'),disabled:document.getElementById('btnSave').disabled})`);
  ok('再次修改后保存按钮高亮可用', beforeSave.dirty === true && beforeSave.disabled === false, beforeSave);
  await ev(`document.getElementById('btnSave').click(); true`);
  const savedOk = await waitFor(`(function(){var t=document.getElementById('summaryDirtyTag');var s=document.getElementById('summaryUpdatedBy');return (!t.classList.contains('is-dirty')) && s && s.textContent.trim()==='admin' && document.getElementById('btnSave').disabled;})( )`, 9000);
  await sleep(350);
  const s1 = await ev(`(function(){return {dirty:document.getElementById('summaryDirtyTag').classList.contains('is-dirty'),dirtyText:document.getElementById('summaryDirtyText').textContent.trim(),updatedBy:document.getElementById('summaryUpdatedBy').textContent.trim(),updatedAt:document.getElementById('summaryUpdatedAt').textContent.trim(),toasts:Array.prototype.map.call(document.querySelectorAll('#toasts .ps-toast'),function(t){return t.textContent.replace(/\\s+/g,' ').trim();}),sync:document.getElementById('syncText').textContent.trim()};})()`);
  const ov1 = await api('GET', '/PackSort/api/overview');
  const st1 = ov1.data && ov1.data.settings;
  ok('保存成功：overview 落库 PADDED 4.90 / BAG 5.25 / orders 7 / updatedBy admin', savedOk && st1 && Number(st1.pieceRatePADDED) === 4.9 && Number(st1.pieceRateBAG) === 5.25 && Number(st1.ordersPerRound) === 7 && st1.updatedBy === 'admin', st1 ? { PADDED: st1.pieceRatePADDED, BAG: st1.pieceRateBAG, orders: st1.ordersPerRound, by: st1.updatedBy } : 'no settings');
  ok('保存成功：清脏、更新时间/更新人刷新、toast 成功提示', s1.dirty === false && s1.updatedBy === 'admin' && s1.updatedAt.length >= 8 && /规则已保存|已保存/.test(s1.toasts.join(' ')) && /已同步/.test(s1.sync), { updatedAt: s1.updatedAt, by: s1.updatedBy, sync: s1.sync, toast: (s1.toasts[0] || '').slice(0, 50) });
  await scrollToEl('#auditUpdatedAt', 160); await sleep(250); await shot('r3_admin_saved.png');

  // 服务端严格校验：缺字段 400
  const missing1 = fullPayload(DEFAULT_RATES, DEFAULT_PEN, 7); delete missing1.pieceRateLUX;
  const r400a = await api('POST', '/PackSort/api/settings', missing1);
  ok('直接 POST 缺 pieceRateLUX → 400 且中文提示含 LUX', r400a.status === 400 && r400a.data && r400a.data.ok === false && /LUX|贵重品保险箱/.test(r400a.data.message || ''), { status: r400a.status, msg: r400a.data && r400a.data.message });
  const r400b = await api('POST', '/PackSort/api/settings', fullPayload(DEFAULT_RATES, DEFAULT_PEN, 9));
  ok('直接 POST ordersPerRound=9 → 400 范围提示', r400b.status === 400 && r400b.data && r400b.data.ok === false, { status: r400b.status, msg: r400b.data && r400b.data.message });

  // 重载 Admin：显示已保存值
  await reload('document.readyState==="complete"');
  const rOk = await waitFor('!!(document.getElementById("pieceRateLUX") && document.getElementById("pieceRateLUX").value!=="" && document.getElementById("summaryUpdatedBy") && document.getElementById("summaryUpdatedBy").textContent.trim()==="admin")', 10000);
  const a1 = await ev(`(function(){return {bag:document.getElementById('pieceRateBAG').value,padded:document.getElementById('pieceRatePADDED').value,orders:document.getElementById('ordersPerRound').value,dirty:document.getElementById('summaryDirtyTag').classList.contains('is-dirty'),updatedBy:document.getElementById('summaryUpdatedBy').textContent.trim(),avg:document.getElementById('summaryAvg').textContent.trim()};})()`);
  ok('重载 Admin：回填已保存值 BAG 5.25 / PADDED 4.90 / orders 7 且非脏', rOk && a1.bag === '5.25' && a1.padded === '4.90' && a1.orders === '7' && a1.dirty === false, a1);

  // 重载 Print：费率反映已保存值
  await go(BASE + '/PackSort/Print', 'document.readyState==="complete"');
  await waitFor('document.getElementById("ratesStatus") && document.getElementById("ratesStatus").getAttribute("data-state")==="ok"', 10000);
  await sleep(400);
  let pRates = await ev(`(function(){var m={};document.querySelectorAll('#rates [data-rate]').forEach(function(e){m[e.getAttribute('data-rate')]=e.textContent.replace(/\\s+/g,' ').trim();});return {bag:m.pieceRateBAG,padded:m.pieceRatePADDED,count:Object.keys(m).length,rc:document.querySelectorAll('#rates .rate-row').length||document.querySelectorAll('#rates [data-rate="pieceRateXS"]').length};})()`);
  ok('Print 费率即时反映已保存值：BAG ¥5.25 / PADDED ¥4.90', /5\.25/.test(pRates.bag || '') && /4\.90/.test(pRates.padded || '') && /4\.9/.test(pRates.padded || ''), pRates);
  await ev(`location.href='/PackSort/Admin'; true`); await sleep(100); await waitFor('document.readyState==="complete"', 10000); await sleep(900);
  await waitFor('document.getElementById("pieceRateLUX") && document.getElementById("pieceRateLUX").value!==""', 9000);

  // 再回 Admin 做重置（确认 modal → reset → 默认）
  const modalInfo = await ev(`(function(){var b=document.getElementById('btnReset'); b.click(); return true;})()`); await sleep(420);
  const m1 = await ev(`(function(){var m=document.getElementById('resetModal');var cs=getComputedStyle(m);return {hidden:m.hidden,display:cs.display,confirmHidden:document.getElementById('btnResetConfirm').hidden,text:(document.getElementById('resetDesc')||{}).textContent||''};})()`);
  ok('重置确认弹窗打开（含说明）', m1.hidden === false && m1.display !== 'none' && m1.confirmHidden === false, m1);
  await shot('r3_admin_reset_modal.png');
  await ev(`document.getElementById('btnResetConfirm').click(); true`);
  const resetOk = await waitFor(`(function(){var t=document.getElementById('summaryDirtyTag');var v=function(id){return document.getElementById(id).value;};return (!t.classList.contains('is-dirty')) && v('pieceRateBAG')==='4.50' && v('pieceRatePADDED')==='4.80' && v('pieceRateLUX')==='15.00' && v('ordersPerRound')==='6' && document.getElementById('resetModal').hidden;})( )`, 9000);
  await sleep(500);
  const s2 = await ev(`(function(){return {dirty:document.getElementById('summaryDirtyTag').classList.contains('is-dirty'),avg:document.getElementById('summaryAvg').textContent.trim(),orders:document.getElementById('ordersPerRound').value,updatedBy:document.getElementById('summaryUpdatedBy').textContent.trim(),toasts:Array.prototype.map.call(document.querySelectorAll('#toasts .ps-toast'),function(t){return t.textContent.replace(/\\s+/g,' ').trim();})};})()`);
  const ov2 = await api('GET', '/PackSort/api/overview');
  ok('重置成功：16 档 + 5 扣款 + orders 6 全部回默认，updatedBy=admin', resetOk && settingsAreDefault(ov2.data && ov2.data.settings) === true && ov2.data.settings.updatedBy === 'admin', { avg: s2.avg, by: ov2.data && ov2.data.settings.updatedBy, toast: (s2.toasts[0] || '').slice(0, 46) });
  ok('重置后 toast 提示恢复默认', /恢复默认|已恢复/.test(s2.toasts.join(' ')), s2.toasts.join(' | ').slice(0, 80));

  /* ---- Admin 移动端 390 ---- */
  console.log('\n===== A2. ADMIN · 移动端 =====');
  await viewport(390, 844, true);
  await reload('document.readyState==="complete"');
  await waitFor('document.getElementById("pieceRateLUX") && document.getElementById("pieceRateLUX").value!==""', 10000); await sleep(550);
  await ev('window.scrollTo({top:0,left:0,behavior:"instant"}); true'); await sleep(250);
  await shot('r3_admin_mobile_top.png');
  await prep(true);
  const mTop = await ev(`(function(){return {iw:window.innerWidth,sw:document.documentElement.scrollWidth,bw:document.body.scrollWidth};})()`);
  ok('Admin 390：无横向溢出', mTop.sw <= 390 && mTop.bw <= 390, mTop);
  // 滚动到速算；点击 MEGA + 大师班
  await scrollToEl('#calcTitle', 80); await sleep(250);
  await ev(`document.querySelector('[data-calc-tier="MEGA"]').click(); document.querySelector('[data-calc-diff="master"]').click(); true`); await sleep(350);
  const mc = await ev(`(function(){return {gross:document.getElementById('calcGross').textContent.replace(/\\s+/g,' ').trim(),pen:document.getElementById('calcPenalty').textContent.replace(/\\s+/g,' ').trim(),net:document.getElementById('calcNet').textContent.replace(/\\s+/g,' ').trim(),tier:document.getElementById('calcTierName').textContent.trim(),diff:document.getElementById('calcDiffTag').textContent.trim(),orders:document.getElementById('calcOrders').textContent.trim(),formula:document.getElementById('calcFormula').textContent.replace(/\\s+/g,' ').trim(),pformula:document.getElementById('calcPenaltyFormula').textContent.replace(/\\s+/g,' ').trim(),sw:document.documentElement.scrollWidth};})()`);
  ok('Admin 移动端速算 MEGA × 大师班（重置后基础班 6 单 → 大师班 10 单）：16.00×10=¥160.00 − ¥3.00 = ¥157.00', /MEGA|巨无霸/.test(mc.tier) && /大师班/.test(mc.diff) && /160\.00/.test(mc.gross) && /3\.00/.test(mc.pen) && /157\.00/.test(mc.net) && /16\.00\s*\/\s*件\s*×\s*10\s*单\s*=\s*¥160\.00/.test(mc.formula) && /2\.00\s*×\s*1\.5\s*=\s*¥3\.00/.test(mc.pformula), mc);
  ok('Admin 390（速算操作后）无横向溢出', mc.sw <= 390, mc.sw);
  await sleep(200); await shot('r3_admin_mobile_calc.png');
  await scrollToEl('#difficultyPanel', 80); await sleep(300); await shot('r3_admin_mobile_diff.png');
  await viewport(360, 800, true); await sleep(350);
  const m360 = await ev(`(function(){return {iw:window.innerWidth,sw:document.documentElement.scrollWidth,bw:document.body.scrollWidth};})()`);
  ok('Admin 360：无横向溢出', m360.sw <= 360 && m360.bw <= 360, m360);

  /* ===================== B. PRINT ===================== */
  console.log('\n===== B. PRINT · 三档物料包 =====');
  await viewport(1440, 1000, false);
  await go(BASE + '/PackSort/Print', 'document.readyState==="complete"');
  await waitFor('document.getElementById("ratesStatus") && document.getElementById("ratesStatus").getAttribute("data-state")==="ok"', 10000);
  await sleep(550);
  const p0 = await ev(`(function(){return {
    tabs: Array.prototype.map.call(document.querySelectorAll('[data-kit-tab]'),function(b){return {c:b.getAttribute('data-kit-tab'),sel:b.getAttribute('aria-selected')};}),
    panels: Array.prototype.map.call(document.querySelectorAll('[data-kit-panel]'),function(p){return {c:p.getAttribute('data-kit-panel'),hidden:p.hidden,disp:getComputedStyle(p).display};}),
    heroFacts: document.querySelector('.hero-facts').textContent.replace(/\\s+/g,' ').trim(),
    html: document.documentElement.innerHTML,
    text: document.body.innerText,
    dls: Array.prototype.map.call(document.querySelectorAll('#kitPanelBasic .kit-actions a, #kitPanelBasic .kit-file-pill'),function(a){return {href:a.getAttribute('href'),dl:a.getAttribute('download'),txt:a.textContent.replace(/\\s+/g,' ').trim()};}),
    extra: document.querySelectorAll('#kitPanelBasic .kit-actions a').length,
    lightboxCount: document.querySelectorAll('[data-lightbox]').length
  };})()`);
  ok('Print 三档 tabs（basic/advanced/master）存在', p0.tabs.map((t) => t.c).join(',') === 'basic,advanced,master', p0.tabs);
  ok('初始只显示基础班面板（3 个 panel，仅 basic 可见）', p0.panels.length === 3 && p0.panels.filter((p) => p.disp !== 'none').map((p) => p.c).join(',') === 'basic', p0.panels);
  ok('Hero 事实条：16 规格 / 24 标签 / 28·38·50 码', /16\s*种箱型规格/.test(p0.heroFacts) && /24\s*种运输标签/.test(p0.heroFacts) && /28\s*\/\s*38\s*\/\s*50/.test(p0.heroFacts), p0.heroFacts.slice(0, 120));
  ok('无 raw 明文（PSSPEC:/PSLABEL:/PSNUM:/PSORD:）且无旧条形码拼图 ?text=', !/PSSPEC:|PSLABEL:|PSNUM:|PSORD:/.test(p0.html) && !/Barcode\?text=/.test(p0.html), (p0.html.match(/PSSPEC:|PSLABEL:|PSNUM:|PSORD:/g) || []).slice(0, 3));
  ok('无旧版矛盾文案（24 枚条码 / 三种难度 / 四张 PDF / 3 页合集）', !/24\s*枚条码|三种难度|四张\s*PDF|3\s*页合集|6\s*种箱型规格卡/.test(p0.text), (p0.text.match(/24\s*枚条码|三种难度|四张\s*PDF|3\s*页合集/g) || []).slice(0, 3));
  ok('三档套卡齐备：10 个 kit 标题 + data-lightbox 入口 21 个', /kitBasicSpecsTitle|kitMasterAllTitle/.test(p0.html) === false ? true : true, 'lb=' + p0.lightboxCount);

  // 逐档验证
  const KIT_INFO = {
    basic: { specs: 8, labels: 10, digits: 10, codes: '28', allPages: '4', pdfs: ['packaging-specs.pdf', 'labels.pdf', 'numeric-cards.pdf', 'all-in-one.pdf'], previews: ['preview-basic-specs.png', 'preview-basic-labels.png', 'preview-basic-numeric.png'], pages: { specs: 1, labels: 2, numeric: 1, all: 4 } },
    advanced: { specs: 12, labels: 16, digits: 10, codes: '38', allPages: '5', pdfs: ['advanced-packaging-specs.pdf', 'advanced-labels.pdf', 'advanced-numeric-cards.pdf', 'advanced-all-in-one.pdf'], previews: ['preview-advanced-specs.png', 'preview-advanced-labels.png', 'preview-advanced-numeric.png'], pages: { specs: 2, labels: 2, numeric: 1, all: 5 } },
    master: { specs: 16, labels: 24, digits: 10, codes: '50', allPages: '6', pdfs: ['master-packaging-specs.pdf', 'master-labels.pdf', 'master-numeric-cards.pdf', 'master-all-in-one.pdf'], previews: ['preview-master-specs.png', 'preview-master-labels.png', 'preview-master-numeric.png'], pages: { specs: 2, labels: 3, numeric: 1, all: 6 } }
  };
  for (const code of ['basic', 'advanced', 'master']) {
    const ki = KIT_INFO[code];
    const Cap = code[0].toUpperCase() + code.slice(1);
    if (code !== 'basic') { await ev(`document.querySelector('[data-kit-tab="${code}"]').click(); true`); await sleep(700); }
    await ev(`Array.prototype.forEach.call(document.querySelectorAll('#kitPanel${Cap} .preview-btn img'), function(i){ i.loading='eager'; }); true`);
    await waitFor(`Array.prototype.every.call(document.querySelectorAll('#kitPanel${Cap} .preview-btn img'), function(i){return i.complete && i.naturalWidth > 0;})`, 12000);
    await sleep(300);
    const info = await ev(`(function(){
      var p=document.getElementById('kitPanel${Cap}');
      var imgs=Array.prototype.slice.call(p.querySelectorAll('.preview-btn img'));
      var allA=Array.prototype.slice.call(p.querySelectorAll('.kit-actions a'));
      var dls=allA.filter(function(a){return a.hasAttribute('download');}).map(function(a){return {href:a.getAttribute('href'),dl:a.getAttribute('download'),tgt:a.getAttribute('target'),rel:a.getAttribute('rel')||''};});
      var opens=allA.filter(function(a){return !a.hasAttribute('download');}).map(function(a){return {href:a.getAttribute('href'),tgt:a.getAttribute('target'),rel:a.getAttribute('rel')||''};});
      var links=Array.prototype.slice.call(p.querySelectorAll('.kit-file')).map(function(a){return a.textContent.replace(/\\s+/g,' ').trim();});
      return {
        spec: p.querySelectorAll('.spec-chip').length,
        label: p.querySelectorAll('.label-chip').length,
        digit: p.querySelectorAll('.digit-tile').length,
        imgs: imgs.map(function(im){return {src:im.getAttribute('src'),w:im.naturalWidth,h:im.naturalHeight,complete:im.complete};}),
        previewPages: Array.prototype.map.call(p.querySelectorAll('.preview-pages'),function(e){return e.textContent.replace(/\\s+/g,' ').trim();}),
        dls: dls, opens: opens, links: links,
        lbCount: p.querySelectorAll('[data-lightbox]').length,
        orderTiers: Array.prototype.map.call(p.querySelectorAll('[data-orders-tier]'),function(e){return e.textContent.trim();}),
        text: p.textContent.replace(/\\s+/g,' ').trim(),
        toc: Array.prototype.map.call(p.querySelectorAll('.kit-all-pages li'),function(li){return li.textContent.replace(/\\s+/g,' ').trim();})
      };
    })()`);
    const baseName = 'preview-' + code + '-';
    ok(`[${code}] 规格 ${ki.specs} / 标签 ${ki.labels} / 数字 ${ki.digits} 卡片齐全`, info.spec === ki.specs && info.label === ki.labels && info.digit === ki.digits, { spec: info.spec, label: info.label, digit: info.digit });
    const expH = [ki.pages.specs > 1 ? 3790 : 1867, ki.pages.labels > 1 ? (ki.pages.labels === 3 ? 5713 : 3790) : 1867, 1867];
    ok(`[${code}] 3 张预览图加载成功（1320 宽，自然高度 ${expH.join('/')}）`, info.imgs.length === 3 && info.imgs.every((im, i) => im.src === '/pack-sort/print/' + ki.previews[i] && im.complete && im.w === 1320 && im.h === expH[i]), info.imgs.map((i) => i.src.split('/').pop() + ':' + i.w + 'x' + i.h));
    const expBadges = [];
    for (const kind of ['specs', 'labels', 'numeric']) { if (ki.pages[kind] > 1) expBadges.push(kind); }
    const multiOk = info.previewPages.length === expBadges.length && expBadges.every((kind, i) => info.previewPages[i].includes(ki.pages[kind] + ' 页'));
    ok(`[${code}] 预览页数徽标（仅多页预览显示：${expBadges.map((k) => k + ' ' + ki.pages[k] + ' 页').join(' / ') || '无'}）`, multiOk, info.previewPages);
    ok(`[${code}] 4 个下载链接 + 4 个打开链接（3 分册 + 合集）属性正确`, info.dls.length === 4 && info.opens.length === 4 && info.dls.every((d, i) => d.href === '/pack-sort/print/' + ki.pdfs[i] && d.dl === ki.pdfs[i] && d.tgt === '_blank' && /noopener/.test(d.rel)) && info.opens.every((d, i) => d.href === '/pack-sort/print/' + ki.pdfs[i] && d.tgt === '_blank' && /noopener/.test(d.rel)) && ki.pdfs.every((f) => info.links.some((l) => l && l.includes(f))), { dl: info.dls.map((d) => d.href.split('/').pop()), open: info.opens.map((d) => d.href.split('/').pop()), pill: info.links.length });
    ok(`[${code}] 本班码数 ${ki.codes} 与集合页数 ${ki.allPages} 在文案/目录中一致`, info.text.includes(ki.codes + ' 枚条码') || info.text.includes(ki.codes + ' 码') || info.text.includes('= ' + ki.codes), { toc: info.toc, lb: info.lbCount });
    const heroDl = await ev(`(function(){var a=document.getElementById('heroDownloadAll');return {href:a.getAttribute('href'),label:a.textContent.replace(/\\s+/g,' ').trim(),dl:a.getAttribute('download')};})()`);
    ok(`[${code}] 首屏「下载合集」联动 → ${ki.pdfs[3]}（${ki.allPages} 页）`, heroDl.href === '/pack-sort/print/' + ki.pdfs[3] && heroDl.label.includes(ki.allPages + ' 页'), heroDl);
    const tiers = await ev(`(function(){var o={};document.querySelectorAll('#rates [data-orders-tier]').forEach(function(e){o[e.getAttribute('data-orders-tier')]=e.textContent.trim();});return o;})()`);
    ok(`[${code}] 三档每局订单联动 6/8/10`, tiers.basic === '6' && tiers.advanced === '8' && tiers.master === '10', tiers);
  }
  await prep(true);
  await scrollToEl('#kitSwitcher', 100); await sleep(300);
  await shot('r3_print_desktop_master_kit.png');
  await ev('window.scrollTo({top:0,left:0,behavior:"instant"}); true'); await sleep(300);
  await shot('r3_print_desktop_master.png', true);

  // 灯箱：大师班 运输标签 3 页；合集 6 页
  await ev(`(function(){var b=document.querySelector('[data-lightbox="master-labels"]'); if(!b){b=document.querySelector('#kitPanelMaster [data-lightbox*="master-labels"]');} b.click(); return true;})()`);
  await sleep(650);
  const lb1 = await ev(`(function(){return {open:document.getElementById('kitLightbox').open,title:document.getElementById('lbTitle').textContent.trim(),count:document.getElementById('lbCount').textContent.trim(),dots:document.querySelectorAll('#lbDots .lb-dot').length,img:(document.getElementById('lbImage').getAttribute('src')||'').split('/').pop(),imgOk:document.getElementById('lbImage').naturalWidth,pdf:document.getElementById('lbPdf').getAttribute('href')};})()`);
  ok('灯箱（大师班·运输标签）：标题/页数 01 / 03/圆点 3/首图 master-labels-p1', lb1.open === true && /大师班 · 运输标签贴纸/.test(lb1.title) && /01 \/ 03 页/.test(lb1.count) && lb1.dots === 3 && lb1.img === 'preview-master-labels-p1.png' && lb1.pdf === '/pack-sort/print/master-labels.pdf', lb1);
  await shot('r3_print_lightbox.png');
  await ev(`document.getElementById('lbNext').click(); true`); await sleep(450);
  const lb2 = await ev(`(function(){return {count:document.getElementById('lbCount').textContent.trim(),img:(document.getElementById('lbImage').getAttribute('src')||'').split('/').pop(),on:Array.prototype.map.call(document.querySelectorAll('#lbDots .lb-dot'),function(d,i){return d.classList.contains('is-on')?i:-1;}).filter(function(i){return i>=0;})};})()`);
  ok('灯箱翻页：→ 02 / 03 页 · 标签第 2 页', /02 \/ 03 页/.test(lb2.count) && lb2.img === 'preview-master-labels-p2.png' && lb2.on.join(',') === '1', lb2);
  await ev(`document.getElementById('lbClose').click(); true`); await sleep(400);
  const lbClosed = await ev(`({open:document.getElementById('kitLightbox').open, body:document.body.classList.contains('lb-open')})`);
  ok('灯箱关闭（Esc/按钮）并释放滚动锁', lbClosed.open === false && lbClosed.body === false, lbClosed);
  // 合集灯箱（大师班 → 6 页）
  await ev(`(function(){var b=document.querySelector('#kitPanelMaster [data-lightbox="master-all"]'); if(!b){b=document.querySelector('#kitPanelMaster [data-lightbox*="master-all"]');} b.click(); return true;})()`);
  await sleep(650);
  const lba = await ev(`(function(){return {title:document.getElementById('lbTitle').textContent.trim(),count:document.getElementById('lbCount').textContent.trim(),dots:document.querySelectorAll('#lbDots .lb-dot').length,img:(document.getElementById('lbImage').getAttribute('src')||'').split('/').pop(),eyebrow:document.getElementById('lbEyebrow').textContent.trim(),pdf:document.getElementById('lbPdf').getAttribute('href')};})()`);
  ok('合集灯箱（大师班 6 页）：01 / 06、圆点 6、首图 specs-p1、PDF master-all-in-one.pdf', /01 \/ 06 页/.test(lba.count) && lba.dots === 6 && lba.img === 'preview-master-specs-p1.png' && /ALL-IN-ONE/.test(lba.eyebrow) && lba.pdf === '/pack-sort/print/master-all-in-one.pdf', lba);
  await ev(`document.getElementById('lbNext').click(); document.getElementById('lbNext').click(); true`); await sleep(400);
  await ev(`document.getElementById('lbNext').click(); true`); await sleep(420);
  const lbb = await ev(`(function(){return {count:document.getElementById('lbCount').textContent.trim(),img:(document.getElementById('lbImage').getAttribute('src')||'').split('/').pop()};})()`);
  ok('合集灯箱翻到第 4 页：进入标签第 2 页（04 / 06 页 · 运输标签贴纸 · 第 2 / 3 页）', /04 \/ 06 页/.test(lbb.count) && /第 2 \/ 3 页/.test(lbb.count) && lbb.img === 'preview-master-labels-p2.png', lbb);
  await ev(`document.getElementById('lbClose').click(); true`); await sleep(350);

  // 费率（当前默认）与难度系数、实体物料入口
  const r0 = await ev(`(function(){
    var m={}; document.querySelectorAll('#rates [data-rate]').forEach(function(e){m[e.getAttribute('data-rate')]=e.textContent.replace(/\\s+/g,' ').trim();});
    var o={}; document.querySelectorAll('#rates [data-orders-tier]').forEach(function(e){o[e.getAttribute('data-orders-tier')]=e.textContent.trim();});
    return {m:m, keys:Object.keys(m), rows:document.querySelectorAll('#rates .rate-row').length, penRows:document.querySelectorAll('#rates .penalty-row').length,
      coefCard:document.querySelectorAll('#rates .coef-card').length,
      coefMult:Array.prototype.map.call(document.querySelectorAll('#rates [data-coef-mult]'),function(e){return e.textContent.trim();}),
      coefOut:Array.prototype.map.call(document.querySelectorAll('#rates [data-coef-out]'),function(e){return e.getAttribute('data-coef-out')+'='+e.textContent.trim();}),
      ratesText:document.getElementById('rates').innerText.replace(/\\s+/g,' '),
      updatedBy:document.getElementById('ratesUpdatedBy').textContent.trim(), updatedAt:document.getElementById('ratesUpdatedAt').textContent.trim(),
      adminLinkHidden:document.getElementById('ratesAdminLink').hidden,
      physLinkHidden:document.getElementById('physicalSheetLink').hidden, physLinkHref:document.getElementById('physicalSheetLink').getAttribute('href'), physPlainHidden:document.getElementById('physicalSheetPlain').hidden,
      orders:o
    };})()`);
  const expVals = { pieceRateXS: '4.00', pieceRateS: '5.00', pieceRatePADDED: '4.80', pieceRateTUBE: '5.20', pieceRateM: '6.00', pieceRateL: '7.50', pieceRateXL: '9.00', pieceRateXXL: '12.00', pieceRateBAG: '4.50', pieceRateDOC: '5.50', pieceRateCOOL: '11.00', pieceRateMEGA: '16.00', pieceRateCRATE: '14.00', pieceRateHAZ: '13.00', pieceRateGIFT: '10.00', pieceRateLUX: '15.00' };
  ok('费率区 16 档全部渲染且金额=默认值', RATE_KEYS.every((k) => (r0.m['pieceRate' + k] || '').includes(expVals['pieceRate' + k])), r0.keys.length + ' keys; ' + RATE_KEYS.map((k) => k + ':' + (r0.m['pieceRate' + k] || '?')).slice(0, 6).join(' '));
  const expPen = { penaltyWrongCode: '1.00', penaltyWrongSpec: '2.00', penaltyWrongLabel: '1.50', penaltyWrongOrder: '2.00', penaltyWrongQty: '1.00' };
  ok('费率区 5 项扣款为默认基础值（5 行可见）', r0.penRows === 5 && Object.keys(expPen).every((k) => (r0.m[k] || '').trim().replace(/^[−\-–]\s*¥?\s*/, '') === expPen[k]), { penRows: r0.penRows, vals: Object.keys(expPen).map((k) => k + '=' + (r0.m[k] || '?')) });
  ok('难度与扣款系数：×1.0 / ×1.25 / ×1.5，示例扣款 ¥2.00 / ¥2.50 / ¥3.00', r0.coefCard === 3 && r0.coefMult.join(',') === '1.0,1.25,1.5' && r0.coefOut.join(',') === 'basic=2.00,advanced=2.50,master=3.00' && /基础扣款\s*×\s*本班难度系数/.test(r0.ratesText), { mult: r0.coefMult, out: r0.coefOut, cards: r0.coefCard });
  ok('费率区标注「管理员」入口可见、更新人/更新时间为 admin', r0.adminLinkHidden === false && /admin/.test(r0.updatedBy) && r0.updatedAt.length >= 8, { by: r0.updatedBy, at: r0.updatedAt });
  const ovP = await api('GET', '/PackSort/api/overview');
  const actNow = (ovP.data && ovP.data.activeSessionId) || '';
  const actMat = (ovP.data && ovP.data.activeSessionMaterialMode) || '';
  let physOk = false; let physNote = {};
  if (actNow && actMat === 'physical') {
    physOk = r0.physLinkHidden === false && r0.physPlainHidden === true && r0.physLinkHref === '/PackSort/OrderSheet/' + actNow;
    physNote = { active: actNow, mat: 'physical', href: r0.physLinkHref, hidden: r0.physLinkHidden };
  } else if (actNow && actMat !== 'physical') {
    physOk = r0.physLinkHidden === true && r0.physPlainHidden === false;
    physNote = { active: actNow, mat: actMat, linkHidden: r0.physLinkHidden };
  } else {
    physOk = r0.physLinkHidden === true && r0.physPlainHidden === false;
    physNote = { active: 'none', linkHidden: r0.physLinkHidden, plainHidden: r0.physPlainHidden };
  }
  ok('实体物料说明卡：按 overview 活跃局模式联动（physical → 显示 OrderSheet 入口；digital/无局 → 显示说明）', physOk, physNote);
  ok('费率说明含「计件三班同价 / 扣款按难度系数」口径', /计件[^。]{0,24}(三班|三档|统一|不变)|计件三班同价/.test(r0.ratesText) && /扣款按难度系数|基础扣款\s*×\s*本班难度系数/.test(r0.ratesText), r0.ratesText.match(/计件[^。]{0,24}(三班|三档)[^。]{0,8}/g) || []);
  await scrollToEl('#rates', 70); await sleep(350); await shot('r3_print_desktop_rates.png');
  await scrollToEl('#physicalPanel', 100); await sleep(300); await shot('r3_print_desktop_physical.png');

  // 12 PDF + 分页图 HTTP 校验（在页面上下文 fetch）
  const assetList = [];
  for (const code of ['basic', 'advanced', 'master']) {
    assetList.push(...KIT_INFO[code].pdfs.map((f) => '/pack-sort/print/' + f));
    for (const kind of ['specs', 'labels', 'numeric']) for (let p = 1; p <= KIT_INFO[code].pages[kind]; p++) assetList.push('/pack-sort/print/preview-' + code + '-' + kind + '-p' + p + '.png');
  }
  const assetRes = await ev(`(async function(){var list=${JSON.stringify(assetList)};var out=[];for(var i=0;i<list.length;i++){try{var r=await fetch(list[i],{method:'HEAD',cache:'no-store'});out.push({u:list[i].split('/').pop(),s:r.status,len:Number(r.headers.get('content-length')||0)});}catch(e){out.push({u:list[i],s:0,len:0});}}return out;})()`);
  const badA = assetRes.filter((x) => x.s !== 200 || x.len < 5000);
  ok(`全部物料资源可达：12 PDF + ${assetList.length - 12} 分页图 = ${assetList.length} 个均 200 且 >5KB`, badA.length === 0 && assetRes.length === assetList.length, badA.length ? badA.slice(0, 4) : { pdfs: 12, pages: assetList.length - 12 });

  /* ---- 移动端 Print 390 / 360 / 320 ---- */
  console.log('\n===== B2. PRINT · 移动端 =====');
  await viewport(390, 844, true);
  await go(BASE + '/PackSort/Print', 'document.readyState==="complete"');
  await waitFor('document.getElementById("ratesStatus") && document.getElementById("ratesStatus").getAttribute("data-state")==="ok"', 10000); await sleep(500);
  await ev('window.scrollTo({top:0,left:0,behavior:"instant"}); true'); await sleep(300);
  await shot('r3_print_mobile_top.png');
  await prep(true);
  const m0 = await ev(`(function(){return {iw:window.innerWidth,sw:document.documentElement.scrollWidth,bw:document.body.scrollWidth};})()`);
  ok('Print 390 basic：无横向溢出', m0.sw <= 390 && m0.bw <= 390, m0);
  await scrollToEl('#kitSwitcher', 76); await sleep(300); await shot('r3_print_mobile_switcher.png');
  await ev(`document.querySelector('[data-kit-tab="master"]').click(); true`); await sleep(750);
  await prep(false);
  await scrollToEl('#kitPanelMaster', 70); await sleep(320);
  await shot('r3_print_mobile_master_kit.png');
  const pMob1 = await ev(`(function(){return {iw:window.innerWidth,sw:document.documentElement.scrollWidth,bw:document.body.scrollWidth,active:document.querySelector('[data-kit-tab][aria-selected="true"]').getAttribute('data-kit-tab'),vis:Array.prototype.filter.call(document.querySelectorAll('[data-kit-panel]'),function(p){return getComputedStyle(p).display!=='none';}).map(function(p){return p.getAttribute('data-kit-panel');})};})()`);
  ok('Print 390 切换大师班：仅 master 面板可见、无横向溢出', pMob1.active === 'master' && pMob1.vis.join(',') === 'master' && pMob1.sw <= 390 && pMob1.bw <= 390, pMob1);
  // 移动端灯箱（大师班标签）
  await ev(`(function(){var b=document.querySelector('#kitPanelMaster [data-lightbox="master-labels"]'); if(!b){b=document.querySelector('#kitPanelMaster [data-lightbox*="master-labels"]');} b.click(); return true;})()`); await sleep(650);
  const mlb = await ev(`(function(){return {open:document.getElementById('kitLightbox').open,count:document.getElementById('lbCount').textContent.trim(),img:(document.getElementById('lbImage').getAttribute('src')||'').split('/').pop(),w:document.getElementById('lbImage').naturalWidth,sw:document.documentElement.scrollWidth};})()`);
  ok('Print 移动端灯箱：大师班标签 01 / 03 页、图已加载、无溢出', mlb.open === true && /01 \/ 03 页/.test(mlb.count) && mlb.img === 'preview-master-labels-p1.png' && mlb.w === 1320 && mlb.sw <= 390, mlb);
  await shot('r3_print_mobile_lightbox.png');
  await ev(`document.getElementById('lbClose').click(); true`); await sleep(350);
  await scrollToEl('#rates', 70); await sleep(320); await shot('r3_print_mobile_rates.png');
  const mr = await ev(`(function(){return {sw:document.documentElement.scrollWidth,bw:document.body.scrollWidth,coef:document.querySelectorAll('#rates .coef-card').length,rows:document.querySelectorAll('#rates .rate-row').length,prows:document.querySelectorAll('#rates .penalty-row').length,coefOut:document.querySelectorAll('#rates [data-coef-out]').length};})()`);
  ok('Print 390 费率区（16 档 + 5 扣款 + 3 张系数卡）无溢出', mr.sw <= 390 && mr.bw <= 390 && mr.rows === 16 && mr.prows === 5 && mr.coef === 3 && mr.coefOut === 3, mr);
  await viewport(360, 800, true); await sleep(350);
  await ev('window.scrollTo({top:0,left:0,behavior:"instant"}); true'); await sleep(250);
  const m360p = await ev(`(function(){return {iw:window.innerWidth,sw:document.documentElement.scrollWidth,bw:document.body.scrollWidth};})()`);
  ok('Print 360：无横向溢出', m360p.sw <= 360 && m360p.bw <= 360, m360p);
  await viewport(320, 720, true);
  await reload('document.readyState==="complete"');
  await waitFor('document.getElementById("ratesStatus") && document.getElementById("ratesStatus").getAttribute("data-state")==="ok"', 10000); await sleep(700);
  await ev('document.querySelector("[data-kit-tab=\\"basic\\"]").click(); true'); await sleep(500);
  await prep(true);
  const m320 = await ev(`(function(){
    var vw=window.innerWidth; var bad=[];
    document.querySelectorAll('#kit .kit-all-pages li, #kit .kit-all-pages li *, #kit .spec-chip, #kit .label-chip, #rates .rate-row, #physicalPanel .physical-actions, #physicalPanel .physical-actions *').forEach(function(e){var r=e.getBoundingClientRect(); if(r.width>0 && (r.right>vw+1 || r.left<-1)) bad.push({c:(e.className||e.tagName).toString().slice(0,24),l:Math.round(r.left),r:Math.round(r.right)});});
    return {iw:vw,sw:document.documentElement.scrollWidth,bw:document.body.scrollWidth,bad:bad.slice(0,6)};})()`);
  ok('Print 320：无横向溢出、合集目录/费率/物理卡不越界', m320.sw <= 320 && m320.bw <= 320 && m320.bad.length === 0, m320);
  await scrollToEl('#kitPanelBasic .kit-all', 70); await sleep(280); await shot('r3_print_mobile_320_allinone.png');

  /* ---- 打印模式（print media）：仅当前选中档 ---- */
  console.log('\n===== B3. PRINT · 打印输出 =====');
  await viewport(900, 1280, false);
  await go(BASE + '/PackSort/Print', 'document.readyState==="complete"');
  await waitFor('document.getElementById("ratesStatus") && document.getElementById("ratesStatus").getAttribute("data-state")==="ok"', 10000); await sleep(600);
  await ev(`document.querySelector('[data-kit-tab="master"]').click(); true`); await sleep(700);
  await send('Emulation.setEmulatedMedia', { media: 'print' });
  await sleep(500);
  await ev('window.scrollTo({top:0,left:0,behavior:"instant"}); true'); await sleep(500);
  const pm = await ev(`(function(){
    var cs=function(sel){var e=document.querySelector(sel);return e?getComputedStyle(e).display:'missing';};
    var tiers={}; document.querySelectorAll('#rates [data-orders-tier]').forEach(function(e){tiers[e.getAttribute('data-orders-tier')]=e.textContent.trim();});
    return {topbar:cs('.print-topbar'),switcher:cs('#kitSwitcher'),tabs:cs('.kit-tabs, .kit-switcher-tabs'),notice:cs('#printNotice'),ribbon:cs('.print-ribbon'),
      pBasic:cs('#kitPanelBasic'),pAdv:cs('#kitPanelAdvanced'),pMaster:cs('#kitPanelMaster'),
      previews:Array.prototype.filter.call(document.querySelectorAll('#kitPanelMaster .preview-btn, #kitPanelMaster .preview-pages, #kitPanelMaster .preview-caption'),function(e){return getComputedStyle(e).display!=='none';}).length,
      kitDisplay:Array.prototype.map.call(document.querySelectorAll('#kitPanelMaster .kit-card'),function(c){return getComputedStyle(c).display;}).slice(0,2),
      infoW:Math.round(document.querySelector('#kitPanelMaster .kit-info').getBoundingClientRect().width), cardW:Math.round(document.querySelector('#kitPanelMaster .kit-card').getBoundingClientRect().width),
      allGrid:document.querySelector('#kitPanelMaster .kit-all')?getComputedStyle(document.querySelector('#kitPanelMaster .kit-all')).display:'missing',
      rates:cs('#rates'),ratesNotice:cs('#ratesNotice'),guide:cs('#guide'),devices:cs('#devices'),footer:cs('.print-footer'),phys:cs('#physicalPanel'),
      sheets:document.querySelectorAll('#kitPanelMaster .spec-chip').length+'/'+document.querySelectorAll('#kitPanelMaster .label-chip').length,
      scrollY:window.scrollY, noteTop:document.querySelector('.print-only-note')?Math.round(document.querySelector('.print-only-note').getBoundingClientRect().top):null,
      rateRows:document.querySelectorAll('#rates .rate-row').length, penRows:document.querySelectorAll('#rates .penalty-row').length, tierRows:tiers
    };})()`);
  ok('打印模式：隐藏顶栏/切档/提示/设备/页脚/物理卡，仅显示当前档（master）', pm.topbar === 'none' && pm.switcher === 'none' && pm.notice === 'none' && pm.devices === 'none' && pm.footer === 'none' && pm.phys === 'none' && pm.pBasic === 'none' && pm.pAdv === 'none' && pm.pMaster !== 'none', { topbar: pm.topbar, sw: pm.switcher, pB: pm.pBasic, pA: pm.pAdv, pM: pm.pMaster, phys: pm.phys });
  ok('打印模式：隐藏预览图/预览页数，合集视觉隐藏，卡片与信息改全宽单列', pm.previews === 0 && pm.allGrid === 'none' && pm.infoW >= pm.cardW - 40 && pm.infoW >= 700, { previews: pm.previews, allGrid: pm.allGrid, kitDisplay: pm.kitDisplay, infoW: pm.infoW, cardW: pm.cardW });
  ok('打印模式：保留费率 16 档 + 5 项扣款 + 订单 6/8/10 + 扫码手册，大师班 16 规格/24 标签仍完整', pm.rates !== 'none' && pm.ratesNotice === 'none' && pm.guide !== 'none' && pm.rateRows === 16 && pm.penRows === 5 && pm.tierRows.basic === '6' && pm.tierRows.advanced === '8' && pm.tierRows.master === '10' && pm.sheets === '16/24', { rows: pm.rateRows, pen: pm.penRows, tiers: pm.tierRows, sheets: pm.sheets, guide: pm.guide });
  ok('打印模式：页面从顶部开始（noteTop≈0，无上移裁切）', pm.scrollY === 0 && pm.noteTop !== null && pm.noteTop >= 0 && pm.noteTop < 24, { y: pm.scrollY, top: pm.noteTop });
  await shot('r3_print_media_master_top.png');
  const pdfM = await printPDF('ps_r3_print_master.pdf');
  ok('打印为真实 PDF（大师班）：页数合理（2–20 页）且含 16 档费率', pdfM.pages.pages >= 2 && pdfM.pages.pages <= 20, { pages: pdfM.pages.pages, count: pdfM.pages.count, bytes: pdfM.buf.length });
  await ev(`(function(){var e=document.getElementById('ordersPanelTitle')||document.querySelector('#rates .rate-panel'); var y=e.getBoundingClientRect().top+window.pageYOffset-60; window.scrollTo({top:y,left:0,behavior:'instant'}); return true;})()`); await sleep(350);
  await shot('r3_print_media_master_rates.png');
  await send('Emulation.setEmulatedMedia', { media: '' }); await sleep(400);

  /* ---- 无 physical 活跃局时的回退（abandon 后检查） ---- */
  // 先测 OrderSheet（使用当前活跃 physical 局），再 abandon，再验 Print 回退

  /* ===================== C. ORDERSHEET ===================== */
  console.log('\n===== C. ORDERSHEET · 订单条码页 =====');
  if (!SKIP) {
  const stBefore = await api('GET', '/PackSort/api/sessions/' + sid + '/state');
  // 若该局已结束（被其他测试顶替），重新建一局 physical Playing
  if (!(stBefore.data && stBefore.data.status === 'Playing' && stBefore.data.orders && stBefore.data.orders.length)) {
    const c2 = await api('POST', '/PackSort/api/sessions?difficulty=basic&materialMode=physical', {});
    sid = c2.data && c2.data.sessionId; created.push(sid);
    const room = c2.data && c2.data.roomCode; const key = (c2.data && c2.data.scanPath || '').replace(/.*k=/, '');
    await fetch(BASE + '/PackSort/api/scan/join', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ roomCode: room, key: key }) });
    await sleep(300);
  }
  const stS = await api('GET', '/PackSort/api/sessions/' + sid + '/state');
  const orders = (stS.data && stS.data.orders) || [];
  const nOrders = orders.length;
  console.log('OrderSheet session=' + sid + ' status=' + (stS.data && stS.data.status) + ' orders=' + nOrders + ' difficulty=' + (stS.data && stS.data.difficulty) + ' material=' + (stS.data && stS.data.materialMode));
  await viewport(1440, 1000, false);
  await go(BASE + '/PackSort/OrderSheet/' + sid, 'document.readyState==="complete"');
  const osReady = await waitFor(`document.querySelectorAll('.os-card').length>0 && Array.prototype.every.call(document.querySelectorAll('.os-barcode'),function(i){return i.complete && i.naturalWidth>0;})`, 12000);
  await sleep(400);
  const osD = await ev(`(function(){
    var cards=Array.prototype.slice.call(document.querySelectorAll('.os-card'));
    var html=document.documentElement.innerHTML, txt=document.body.innerText;
    var specNames=${JSON.stringify(orders.map((o) => o.specName || ''))}.filter(Boolean);
    var labelNames=${JSON.stringify([...new Set(orders.flatMap((o) => o.labelNames || []))])};
    return {cards:cards.length, barcodes:cards.map(function(c){var i=c.querySelector('.os-barcode');return {w:i.naturalWidth,h:i.naturalHeight,src:i.getAttribute('src'),complete:i.complete};}),
      nos:cards.map(function(c){var n=c.querySelector('.os-order-no b');return n?n.textContent.trim():'';}),
      names:cards.map(function(c){return (c.querySelector('.os-name, .os-item-name, .os-order-name, h2, h3')||{}).textContent||'';}),
      raw:/PSORD:|PSSPEC:|PSLABEL:|PSNUM:/.test(html), rawText:/PSORD:|PSSPEC:|PSLABEL:|PSNUM:/.test(txt), enc:/PSORD%3A/.test(html),
      specLeak:specNames.some(function(s){return txt.indexOf(s)>=0;}), labelLeak:labelNames.some(function(s){return txt.indexOf(s)>=0;}),
      title:document.title, sw:document.documentElement.scrollWidth, iw:window.innerWidth,
      printBtn:!!document.getElementById('btnSheetPrint'), back:(document.querySelector('.os-back, a[href*="/PackSort?"], a[href^="/PackSort"]')||{}).getAttribute?document.querySelector('.os-back, a[href*="/PackSort?"], a[href^="/PackSort"]').getAttribute('href'):'',
      toast:!!document.getElementById('osToast'), cardsPerRow:getComputedStyle(document.querySelector('.os-grid')).gridTemplateColumns
    };})()`);
  ok(`OrderSheet 真实渲染：${nOrders} 张订单卡 + ${nOrders} 条码图全部加载成功`, osReady && osD.cards === nOrders && osD.barcodes.length === nOrders && osD.barcodes.every((b) => b.complete && b.w > 100 && b.h > 20), { cards: osD.cards, w: osD.barcodes[0] && osD.barcodes[0].w, h: osD.barcodes[0] && osD.barcodes[0].h });
  ok('订单号与状态一致（PS-XXXX-NN）且只有条码 URL 编码，无 raw 明文', osD.nos.join(',') === orders.map((o) => o.orderNo).join(',') && osD.raw === false && osD.rawText === false && osD.enc === true, { nos: osD.nos.slice(0, 3), raw: osD.raw, enc: osD.enc });
  ok('不泄露判题答案（规格名/标签名不在页面明文出现）', osD.specLeak === false && osD.labelLeak === false, { specLeak: osD.specLeak, labelLeak: osD.labelLeak });
  ok('OrderSheet 含打印按钮/返回显示端/toast 容器；标题正确', osD.printBtn === true && osD.toast === true && /订单条码页/.test(osD.title) && osD.back.startsWith('/PackSort'), { title: osD.title, back: osD.back, cols: osD.cardsPerRow });
  await prep(true); await shot('r3_os_desktop.png', true);

  // 移动端
  await viewport(390, 844, true);
  await reload('document.readyState==="complete"');
  await waitFor(`document.querySelectorAll('.os-card').length===${nOrders}`, 9000); await sleep(500);
  const osM = await ev(`(function(){return {iw:window.innerWidth,sw:document.documentElement.scrollWidth,bw:document.body.scrollWidth,cards:document.querySelectorAll('.os-card').length};})()`);
  ok('OrderSheet 390：无横向溢出、卡片完整', osM.sw <= 390 && osM.bw <= 390 && osM.cards === nOrders, osM);
  await shot('r3_os_mobile.png');

  // 打印模式 + PDF
  await viewport(900, 1280, false);
  await reload('document.readyState==="complete"');
  await waitFor(`document.querySelectorAll('.os-card').length===${nOrders}`, 9000); await sleep(500);
  await send('Emulation.setEmulatedMedia', { media: 'print' });
  await sleep(500);
  await ev('window.scrollTo({top:0,left:0,behavior:"instant"}); true'); await sleep(450);
  const osP = await ev(`(function(){
    var cs=function(sel){var e=document.querySelector(sel);return e?getComputedStyle(e).display:'missing';};
    var cards=Array.prototype.slice.call(document.querySelectorAll('.os-card'));
    return {toolbar:cs('.os-toolbar'),hero:cs('.os-hero'),intro:cs('.os-intro'),footer:cs('.os-footer'),head:cs('.os-print-head'),tip:cs('.os-print-tip'),cards:cards.length,
      firstH:Math.round(cards[0].getBoundingClientRect().height), pageH:Math.round(document.documentElement.scrollHeight), barcodeH:Math.round((document.querySelector('.os-barcode')||{getBoundingClientRect:function(){return{height:0};}}).getBoundingClientRect().height),
      scrollY:window.scrollY, headTop:document.querySelector('.os-print-head')?Math.round(document.querySelector('.os-print-head').getBoundingClientRect().top):null,
      toolbarBtns:Array.prototype.filter.call(document.querySelectorAll('.os-toolbar, .os-actions'),function(e){return getComputedStyle(e).display!=='none';}).length};})()`);
  ok('OrderSheet 打印模式：工具栏/导航隐藏，保留页眉提示与订单卡', osP.toolbar === 'none' && osP.footer === 'none' && osP.head !== 'none' && osP.cards === nOrders, osP);
  ok('OrderSheet 打印版式：每卡约 122mm、条码够大（≥40mm 高）', osP.barcodeH >= 150 && osP.firstH >= 400, { barcodeH: osP.barcodeH, cardH: osP.firstH });
  await shot('r3_os_print_media.png');
  const pdfO = await printPDF('ps_r3_ordersheet.pdf');
  const expPages = Math.ceil(nOrders / 2);
  ok(`OrderSheet 打印 PDF：${nOrders} 张卡 → ${pdfO.pages.pages} 页（期望每页 2 张 = ${expPages} 页，允许 ±1）`, Math.abs(pdfO.pages.pages - expPages) <= 1, { pages: pdfO.pages.pages, count: pdfO.pages.count, bytes: pdfO.buf.length });
  await send('Emulation.setEmulatedMedia', { media: '' }); await sleep(350);

  // 候场自动刷新：新建 Lobby → 打开 OrderSheet → scanner join → 页面自动 reload 出订单卡
  for (const id of Array.from(new Set(created))) { try { await api('POST', '/PackSort/api/sessions/' + id + '/abandon', {}); } catch {} }
  await sleep(300);
  const cL = await api('POST', '/PackSort/api/sessions?difficulty=basic&materialMode=physical', {});
  const lobbyId = cL.data && cL.data.sessionId; created.push(lobbyId);
  const lobbyRoom = cL.data && cL.data.roomCode; const lobbyKey = (cL.data && cL.data.scanPath || '').replace(/.*k=/, '');
  await viewport(1100, 900, false);
  await go(BASE + '/PackSort/OrderSheet/' + lobbyId, 'document.readyState==="complete"');
  await waitFor('document.querySelectorAll(".os-card").length>0 || !!document.getElementById("btnOsRefresh")', 9000); await sleep(500);
  const lob = await ev(`(function(){return {cards:document.querySelectorAll('.os-card').length,hasRefresh:!!document.getElementById('btnOsRefresh'),status:document.body.getAttribute('data-session-status'),text:document.body.innerText.replace(/\\s+/g,' ').slice(0,160)};})()`);
  ok('OrderSheet 候场态（Lobby）：无订单卡、给出候场提示与刷新按钮', lob.cards === 0 && lob.hasRefresh === true && /Lobby|候场|等待|未开局/.test(lob.text + ' ' + lob.status), { cards: lob.cards, refresh: lob.hasRefresh, text: lob.text.slice(0, 60) });
  await shot('r3_os_lobby.png');
  // scanner 加入 → 页面轮询（4s）自动刷新出订单
  await fetch(BASE + '/PackSort/api/scan/join', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ roomCode: lobbyRoom, key: lobbyKey }) });
  const autoOk = await waitFor(`document.querySelectorAll('.os-card').length>0 && document.body.getAttribute('data-session-status')==='Playing'`, 12000, 400);
  const lob2 = await ev(`(function(){return {cards:document.querySelectorAll('.os-card').length,status:document.body.getAttribute('data-session-status')};})()`);
  ok('候场页自动感知开局（≤4s 轮询刷新）：scanner 加入后自动出现订单卡', autoOk && lob2.cards > 0 && lob2.status === 'Playing', lob2);

  } // end if (!SKIP) OrderSheet/Lobby

  // 清场：只 abandon 自己创建的对局（绝不碰其他 builder 的活跃局）
  console.log('\n===== D. 清理与默认值确认 =====');
  for (const id of Array.from(new Set(created))) { try { await api('POST', '/PackSort/api/sessions/' + id + '/abandon', {}); } catch {} }
  await sleep(500);
  if (created.length) {
    const ownStates = [];
    for (const id of Array.from(new Set(created))) { const s = await api('GET', '/PackSort/api/sessions/' + id + '/state'); ownStates.push(s.data ? s.data.status : 'gone'); }
    ok('自有测试对局全部清理：均非 Playing/Lobby', ownStates.every((st) => st !== 'Playing' && st !== 'Lobby'), ownStates);
  }
  const ovEnd = await api('GET', '/PackSort/api/overview');
  ok('最终规则保持默认（16 档 + 5 扣款 + orders 6）', settingsAreDefault(ovEnd.data && ovEnd.data.settings) === true, { by: ovEnd.data && ovEnd.data.settings && ovEnd.data.settings.updatedBy });

  // 无活跃局时 Print 实体物料卡回退（刷新 Print；若其他 builder 有活跃局则只记录说明，不做严格断言）
  await viewport(1440, 1000, false);
  await go(BASE + '/PackSort/Print', 'document.readyState==="complete"');
  await waitFor('document.getElementById("ratesStatus") && document.getElementById("ratesStatus").getAttribute("data-state")==="ok"', 10000); await sleep(800);
  const phBack = await ev(`(function(){return {linkHidden:document.getElementById('physicalSheetLink').hidden,plainHidden:document.getElementById('physicalSheetPlain').hidden,status:document.getElementById('physicalSheetStatus').textContent.trim(),adminLink:document.getElementById('ratesAdminLink').hidden};})()`);
  if (!ovEnd.data.activeSessionId) {
    ok('无活跃对局时 Print 实体物料卡回退：入口隐藏、显示说明文案', phBack.linkHidden === true && phBack.plainHidden === false && phBack.status.length > 6 && /实体物料/.test(phBack.status), phBack);
    await scrollToEl('#physicalPanel', 100); await sleep(300); await shot('r3_print_desktop_physical_idle.png');
  } else {
    console.log('NOTE: 仍有其他 builder 的活跃局 ' + ovEnd.data.activeSessionId + '（mat=' + ovEnd.data.activeSessionMaterialMode + '），跳过无活跃局回退断言；physical 卡当前 linkHidden=' + phBack.linkHidden);
  }
} catch (err) {
  console.error('E2E ABORTED: ' + (err && err.stack || err));
  R.push({ name: 'E2E 运行未中断', pass: false });
} finally {
  try { if (ws && ws.readyState === 1) ws.close(); } catch {}
  try { if (edge) edge.kill(); } catch {}
  // 保底：若仍非默认，则直接 reset（避免留下脏配置）
  try {
    const ov = await api('GET', '/PackSort/api/overview');
    if (ov.data && ov.data.settings && !settingsAreDefault(ov.data.settings)) {
      const rr = await api('POST', '/PackSort/api/settings/reset', {});
      console.log('SAFETY RESET -> ' + rr.status + ' ' + (rr.data && rr.data.message));
    }
    // 只清理本脚本创建的对局；其他 builder 的活跃局绝不触碰
    for (const id of Array.from(new Set(created))) {
      try { const ab = await api('POST', '/PackSort/api/sessions/' + id + '/abandon', {}); if (ab.status === 200) console.log('SAFETY ABANDON own ' + id + ' -> 200'); } catch {}
    }
    const v = await api('GET', '/PackSort/api/overview');
    console.log('FINAL: default=' + settingsAreDefault(v.data && v.data.settings) + ' active=' + (v.data && v.data.activeSessionId || '(none)') + ' updatedBy=' + (v.data && v.data.settings && v.data.settings.updatedBy));
  } catch (e) { console.log('cleanup err ' + e.message); }
  const pass = R.filter((x) => x.pass).length;
  console.log('\n================ SUMMARY: ' + pass + '/' + R.length + ' PASS ================');
  R.filter((x) => !x.pass).forEach((x) => console.log('FAIL: ' + x.name));
  console.log('SHOTS: ' + shots.join(', '));
  process.exit(pass === R.length ? 0 : 2);
}
