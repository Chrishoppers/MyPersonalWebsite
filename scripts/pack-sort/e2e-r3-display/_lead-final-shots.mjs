/* Lead final clean-build screenshots: r3-landing-clean.png + r3-advanced-auto-judge.png + r3-master-auto-judge.png */
const BASE = 'http://127.0.0.1:5088';
const SHOTS = 'C:/Users/CSH/Desktop/1/docs/pack-sort/screenshots/';
const fs = await import('node:fs');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const mode = (process.env.SHOT_MODE || process.argv[2] || 'all').toLowerCase();

let task;
try { task = await useTaskSpace('pack-sort-lead-final'); } catch { task = await createTaskSpace('pack-sort-lead-final'); }
const page = task.page('p1');
await page.cdp('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });

async function waitUi(fn, arg, timeout = 15000) {
  try { await page.waitForFunction(fn, arg, { timeout }); return true; } catch { return false; }
}
async function waitImages(timeout = 7000) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeout) {
    const pending = await page.evaluate(() => [...document.images].filter((i) => i.getClientRects().length && i.getAttribute('src') && !i.complete).length);
    if (!pending) return true;
    await sleep(160);
  }
  return false;
}
async function call(method, path, body) {
  return await page.evaluate(async ({ method, path, body }) => {
    const opt = { method, headers: {} };
    if (body !== undefined) { opt.headers['Content-Type'] = 'application/json'; opt.body = JSON.stringify(body); }
    const r = await fetch(path, opt);
    const txt = await r.text();
    let data = null;
    try { data = JSON.parse(txt); } catch { data = txt; }
    return { status: r.status, data };
  }, { method, path, body });
}
async function login() {
  await page.goto(BASE + '/PackSort');
  await sleep(700);
  const path = await page.evaluate(() => location.pathname);
  if (path.indexOf('/Auth/Login') >= 0 || path.indexOf('/Login') >= 0) {
    await waitUi(() => !!document.querySelector('input[type="password"]'), undefined, 8000);
    await page.evaluate(() => {
      const u = document.querySelector('input[name="username"], input[name="Username"], #loginUser, #Username, input[name="userName"]');
      const p = document.querySelector('input[type="password"]');
      const set = (el, v) => { el.value = v; el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); };
      if (u) set(u, 'admin');
      if (p) set(p, 'admin123456');
      const f = (u && u.form) || document.querySelector('form');
      if (f) f.submit();
    });
    await sleep(1400);
    await page.goto(BASE + '/PackSort');
    await sleep(800);
  }
  const who = await page.evaluate(() => ({ path: location.pathname, user: document.querySelector('#passUsername') && document.querySelector('#passUsername').textContent.trim() }));
  console.log('LOGIN', JSON.stringify(who));
  return who;
}
async function landingReady() {
  await waitUi(() => {
    const v = document.querySelector('#view-landing');
    return v && !v.classList.contains('hidden') && document.querySelectorAll('#difficultyCards .diff-card').length >= 3;
  }, undefined, 20000);
  await sleep(1000);
  await waitImages();
  await sleep(350);
}
async function shot(name) {
  await page.screenshot({ path: SHOTS + name });
  console.log('SHOT', name);
}

await login();
if (mode === 'landing' || mode === 'all') {
  await landingReady();
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
  await sleep(400);
  await waitImages();
  await sleep(500);
  await shot('r3-landing-clean.png');
}
if (mode === 'auto' || mode === 'all') {
  for (const diff of ['advanced', 'master']) {
    const cr = await call('POST', `/PackSort/api/sessions?difficulty=${diff}&materialMode=digital`);
    const s = cr.data || {};
    if (!s.sessionId) { console.log('CREATE_FAIL', diff, cr.status, JSON.stringify(cr.data).slice(0, 240)); continue; }
    const j = await call('POST', '/PackSort/api/scan/join', { roomCode: s.roomCode, key: s.scannerKey });
    const st0 = await call('GET', `/PackSort/api/sessions/${s.sessionId}/state`);
    const st = st0.data || {};
    const active = (st.orders || []).find((o) => o.id === st.activeOrderId) || (st.orders || [])[0];
    if (!active || !active.barcode) { console.log('NO_ACTIVE', diff, j.status, st0.status); await call('POST', `/PackSort/api/sessions/${s.sessionId}/abandon`, {}); continue; }
    const act = await call('POST', `/PackSort/api/sessions/${s.sessionId}/action`, { type: 'scan', rawCode: active.barcode, key: s.scannerKey, actionId: 'leadshot-' + Date.now() });
    console.log('ACT', diff, act.status, act.data && act.data.outcome, 'stage=', (act.data && act.data.state && (act.data.state.orders || []).find((o) => o.id === act.data.state.activeOrderId) || {}).stage);
    await page.goto(BASE + '/PackSort?session=' + s.sessionId);
    const ok = await waitUi(() => {
      const v = document.querySelector('#view-playing');
      const opts = document.querySelectorAll('#workspace .spec-options .spec-opt');
      return v && !v.classList.contains('hidden') && opts.length >= 8 && !document.querySelector('#workspace .ws-empty');
    }, undefined, 20000);
    await sleep(1200);
    await waitImages();
    await sleep(500);
    await shot(diff === 'advanced' ? 'r3-advanced-auto-judge.png' : 'r3-master-auto-judge.png');
    console.log('READY', diff, ok, await page.evaluate(() => ({ view: (document.querySelector('#view-playing') && !document.querySelector('#view-playing').classList.contains('hidden')), opts: document.querySelectorAll('#workspace .spec-options .spec-opt').length, stage: (document.querySelector('#workspace .ws-stage') || {}).className || '' })));
    if (diff === 'master') {
      // 等 toast 淡出后补一张干净的 390 移动端自主判箱
      await sleep(4200);
      await page.cdp('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
      await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
      await sleep(700);
      await waitImages();
      await sleep(400);
      await shot('r3-mobile-auto-judge.png');
      await page.cdp('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
      await sleep(300);
    }
    await call('POST', `/PackSort/api/sessions/${s.sessionId}/abandon`, {});
    await page.goto(BASE + '/PackSort');
    await sleep(700);
  }
  // 实体物料大师班：订单→规格（无条码、无推荐）截图
  {
    const cr = await call('POST', `/PackSort/api/sessions?difficulty=master&materialMode=physical`);
    const s = cr.data || {};
    if (s.sessionId) {
      await call('POST', '/PackSort/api/scan/join', { roomCode: s.roomCode, key: s.scannerKey });
      const st0 = (await call('GET', `/PackSort/api/sessions/${s.sessionId}/state`)).data || {};
      const o = (st0.orders || []).find((x) => x.id === st0.activeOrderId) || (st0.orders || [])[0];
      const a1 = await call('POST', `/PackSort/api/sessions/${s.sessionId}/action`, { type: 'scan', rawCode: o.barcode, key: s.scannerKey, actionId: 'leadshot-o-' + Date.now() });
      console.log('PHYS_ORDER', a1.status, a1.data && a1.data.outcome);
      const M = { tablet: 'PADDED', ssd: 'PADDED', poster: 'TUBE', poster_roll: 'TUBE', coffee: 'BAG', certificates: 'DOC', icecream: 'COOL', ring: 'GIFT', figure: 'LUX', powerstation: 'HAZ' };
      let code = M[o.sku];
      const [a, b, c] = o.dimsCm || [];
      if (!code && o.dimsCm) {
        for (const sp of st0.specs || []) {
          const [x, y, z] = sp.dimsCm || [];
          if (x >= a + 1 && y >= b + 1 && z >= c + 1 && sp.maxWeightKg >= o.weightKg) { code = sp.code; break; }
        }
      }
      console.log('PHYS_SPEC', o.sku, code);
      if (code) {
        const a2 = await call('POST', `/PackSort/api/sessions/${s.sessionId}/action`, { type: 'scan', rawCode: 'PSSPEC:' + code, key: s.scannerKey, actionId: 'leadshot-s-' + Date.now() });
        console.log('PHYS_SPEC_ACT', a2.status, a2.data && a2.data.outcome);
      }
      await page.goto(BASE + '/PackSort?session=' + s.sessionId);
      const ok2 = await waitUi(() => {
        const v = document.querySelector('#view-playing');
        const opts = document.querySelectorAll('#workspace .spec-options .spec-opt');
        return v && !v.classList.contains('hidden') && opts.length >= 8 && !document.querySelector('#workspace .ws-empty');
      }, undefined, 20000);
      await sleep(1200);
      await waitImages();
      await sleep(500);
      await shot('r3-physical-spec-no-barcode.png');
      console.log('PHYS_READY', ok2, await page.evaluate(() => ({ opts: document.querySelectorAll('#workspace .spec-options .spec-opt').length, barcodeImgs: [...document.querySelectorAll('#view-playing img')].filter((i) => i.getClientRects().length && /Barcode/i.test(i.getAttribute('src') || '')).length })));
      await call('POST', `/PackSort/api/sessions/${s.sessionId}/abandon`, {});
      await page.goto(BASE + '/PackSort');
      await sleep(700);
    }
  }
  // 390 结算：加载一局已结算的大师班（API 测试产生），初始加载不弹 toast，画面干净
  {
    const ov = (await call('GET', '/PackSort/api/overview')).data || {};
    const rounds = ov.recentRounds || [];
    const r = rounds.find((x) => x.grade === 'S' && (x.totalOrders === 10 || x.orderCount === 10)) || rounds[0];
    console.log('FINISH_ROUND', r && JSON.stringify({ id: r.id, grade: r.grade, totalOrders: r.totalOrders || r.orderCount, diff: r.difficulty, mode: r.materialMode }));
    if (r && r.id) {
      await page.cdp('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
      await page.goto(BASE + '/PackSort?session=' + r.id);
      const okf = await waitUi(() => {
        const v = document.querySelector('#view-finished');
        return v && !v.classList.contains('hidden') && document.querySelector('#finishGrade');
      }, undefined, 20000);
      await sleep(1800);
      await waitImages();
      await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
      await sleep(500);
      await shot('r3-mobile-finished.png');
      console.log('FINISH_READY', okf, await page.evaluate(() => ({ grade: document.querySelector('#finishGrade').textContent.trim(), net: document.querySelector('#finishNet').textContent.trim(), toasts: document.querySelectorAll('#psToasts .ps-toast').length, w: document.documentElement.scrollWidth })));
      await page.cdp('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
      await page.goto(BASE + '/PackSort');
      await sleep(700);
    }
  }
}
console.log('DONE', new Date().toISOString());
