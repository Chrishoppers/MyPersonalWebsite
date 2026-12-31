/* R4 display E2E — mobile 390×844 pass (real Chromium via ego-browser task space, same task space/page resized).
   Checks: landing (goods+5+basic selected state, options, leaderboard with tabs/chips), goods+5min Playing (created via API, joined via API, opened by ?session=),
   timed-out Finished (reopens the timeout-session sample with ?session=), no horizontal scroll (docEl.scrollWidth <= innerWidth + 1) at each stop.
   Screenshots: mobile-landing-390.png, mobile-landing-options-390.png, mobile-leaderboard-390.png, mobile-goods-playing-390.png,
                mobile-timed-finished-390.png, mobile-timed-finished-lb-390.png. */
import { BASE, sleep, call, getState, waitUi, waitImages, ensureAdminLogin, getPage, audit, viewShot } from './lib.mjs';
import { makeChecker, selectLanding } from './r4help.mjs';

const { findings, log, check, save } = makeChecker('mobile-390');
findings.context = { startedAt: new Date().toISOString() };
const TIMED_OUT_SID = '9063f30a990e426ea33a3eba86ce028c'; /* from _run-timeout-3.log: goods+5min+basic, 7/24, timedOut Finished */
const page = await getPage(390, 844);
const sleepMs = sleep;
const shot = async (name) => { await waitImages(page, 5000).catch(() => {}); await sleep(180); await viewShot(page, name); findings.shots.push(name); log('SHOT', name); return name; };
const overflow = async () => await page.evaluate(() => ({ iw: window.innerWidth, ih: window.innerHeight, docW: document.documentElement.scrollWidth, bodyW: document.body.scrollWidth, sx: window.scrollX }));
const scrollToSel = async (sel, off) => { await page.evaluate(({ sel, off }) => { const e = document.querySelector(sel); if (e) { const r = e.getBoundingClientRect(); window.scrollTo(0, Math.max(0, r.top + window.scrollY - off)); } }, { sel, off }); await sleep(480); };
const scrollTop = async () => { await page.evaluate(() => window.scrollTo(0, 0)); await sleep(420); };
let sid = '';

try {
  await ensureAdminLogin(page);
  await waitUi(page, () => { const e = document.querySelector('#view-landing'); return e && !e.hidden && document.querySelectorAll('#difficultyCards .diff-card').length >= 3 && document.querySelectorAll('#timeLimitOptions [data-time-limit]').length === 3; }, undefined, 15000);
  await sleep(600);
  const ov0 = await overflow();
  check('移动端 390：Landing 无横向滚动（scrollWidth=' + ov0.docW + ' <= innerWidth+1=' + (ov0.iw + 1) + '）', ov0.docW <= ov0.iw + 1, ov0);
  const land = await page.evaluate(() => ({
    modeOpts: document.querySelectorAll('#materialModeOptions [data-material-mode]').length,
    timeOpts: document.querySelectorAll('#timeLimitOptions [data-time-limit]').length,
    diffCards: [...document.querySelectorAll('#difficultyCards .diff-card')].map((e) => ({ d: e.getAttribute('data-diff'), t: e.innerText.replace(/\s+/g, ' ').trim().slice(0, 110) })),
    primaryBtn: (document.querySelector('#btnStart') || {}).innerText,
    btnRect: (() => { const b = document.querySelector('#btnStart'); if (!b) return null; const r = b.getBoundingClientRect(); return { l: Math.round(r.left), r: Math.round(r.right), w: Math.round(r.width), vw: innerWidth }; })()
  }));
  check('移动端 390：三物料 + 三时长 + 三档卡渲染，主按钮可见且在视口内', land.modeOpts === 3 && land.timeOpts === 3 && land.diffCards.length === 3 && land.btnRect && land.btnRect.l >= 0 && land.btnRect.r <= land.btnRect.vw + 1, land);
  await scrollTop();
  await shot('mobile-landing-390.png');

  /* choose goods + 5 + basic (touch-like click through DOM click), verify selected state + summary on mobile */
  await scrollToSel('#materialModeOptions', 120);
  await sleep(150);
  await selectLanding(page, { mode: 'goods', diff: 'basic', tl: 5 });
  await sleep(420);
  const sel = await page.evaluate(() => ({
    mode: [...document.querySelectorAll('#materialModeOptions .is-selected[data-material-mode]')].map((e) => e.getAttribute('data-material-mode')),
    tl: [...document.querySelectorAll('#timeLimitOptions .is-selected[data-time-limit]')].map((e) => e.getAttribute('data-time-limit')),
    diff: [...document.querySelectorAll('#difficultyCards .diff-card.is-selected')].map((e) => e.getAttribute('data-diff')),
    btn: (document.querySelector('#btnStart') || {}).innerText.replace(/\s+/g, ' ').trim()
  }));
  check('移动端 390：点选 goods + 5 分钟 + basic，选中态正确，主按钮文案为「基础班 · 限时 5 分钟」（物料选择由选中态/引导 chip 体现）', sel.mode.join() === 'goods' && sel.tl.join() === '5' && sel.diff.join() === 'basic' && /基础班/.test(sel.btn) && /限时 5 分钟/.test(sel.btn), sel);
  await scrollToSel('#difficultySection', 64);
  await sleep(250);
  const ov1 = await overflow();
  check('移动端 390：选区（物料/时长/档位卡）无横向滚动', ov1.docW <= ov1.iw + 1, ov1);
  await shot('mobile-landing-options-390.png');

  /* leaderboard on mobile */
  await scrollToSel('#leaderboardBody', 190);
  await sleep(700);
  const ov2 = await overflow();
  const lb = await page.evaluate(() => ({
    tabs: [...document.querySelectorAll('#leaderboardTabs [data-lb-time]')].map((e) => ({ t: e.getAttribute('data-lb-time'), on: e.classList.contains('is-active') || e.getAttribute('aria-selected') === 'true' })),
    chips: [...document.querySelectorAll('#leaderboardFilters [data-lb-diff]')].map((e) => e.getAttribute('data-lb-diff')),
    rows: document.querySelectorAll('#leaderboardBody .lb-row').length,
    summary: (document.querySelector('#lbSummary') || {}).innerText.replace(/\s+/g, ' ').trim(),
    bodyW: (() => { const b = document.querySelector('#leaderboardBody'); return b ? Math.round(b.getBoundingClientRect().width) : 0; })(),
    rowOverflow: [...document.querySelectorAll('#leaderboardBody .lb-row')].map((e) => Math.round(e.getBoundingClientRect().right)).filter((r) => r > innerWidth + 1).length
  }));
  check('移动端 390：限时榜渲染（tab 2 个 / 难度 chips 4 个 / 有数据行=' + lb.rows + ' / 无行超出视口=' + lb.rowOverflow + '）且无横向滚动', lb.tabs.length === 2 && lb.chips.length === 4 && lb.rows >= 1 && lb.rowOverflow === 0 && ov2.docW <= ov2.iw + 1, Object.assign({ ov: ov2 }, lb));
  await shot('mobile-leaderboard-390.png');

  /* mobile Playing: goods + 5min + basic via API create/join, open with ?session= */
  await scrollTop();
  const cr = await call(page, 'POST', '/PackSort/api/sessions', { difficulty: 'basic', materialMode: 'goods', timeLimitMinutes: 5 });
  const cj = cr.data || {};
  sid = cj.sessionId || cj.id || (cj.state && cj.state.id) || '';
  const key = cj.scannerKey || cj.key || '';
  const room = cj.roomCode || (cj.state && cj.state.roomCode) || '';
  const jr = await call(page, 'POST', '/PackSort/api/scan/join', { roomCode: room, key });
  await sleep(450);
  const st0 = await getState(page, sid);
  await page.goto(BASE + '/PackSort?session=' + sid);
  await waitUi(page, () => { const e = document.querySelector('#view-playing'); return e && !e.hidden && document.querySelector('#statTimer'); }, undefined, 12000);
  await sleep(1200);
  const ov3 = await overflow();
  const a3 = await audit(page);
  const uiM = await page.evaluate(() => {
    const r = (s) => { const e = document.querySelector(s); if (!e) return null; const b = e.getBoundingClientRect(); return { l: Math.round(b.left), r: Math.round(b.right), t: Math.round(b.top), w: Math.round(b.width), h: Math.round(b.height) }; };
    const topbar = document.querySelector('#view-playing .playing-topbar, #view-playing .topbar, #view-playing .shift-bar');
    return {
      timer: (document.querySelector('#statTimer') || {}).innerText, timerLabel: (document.querySelector('#statTimerLabel') || {}).innerText, timerCls: (document.querySelector('#statTimer') || {}).className,
      badge: (document.querySelector('#shiftTimedBadge') || {}).innerText, badgeCls: (document.querySelector('#shiftTimedBadge') || {}).className,
      topbar: topbar ? { sw: topbar.scrollWidth, cw: topbar.clientWidth, h: Math.round(topbar.getBoundingClientRect().height) } : null,
      wideVisible: [...document.querySelectorAll('#view-playing *')].filter((e) => { const b = e.getBoundingClientRect(); const cs = getComputedStyle(e); return b.width > 0 && b.height > 0 && cs.position !== 'fixed' && e.offsetParent !== null && b.right > innerWidth + 1 && !e.closest('.orders-list, .ai-panel, .quick-guide, .toast-wrap'); }).slice(0, 6).map((e) => (e.tagName + '.' + String(e.className).split(' ')[0] + ':' + Math.round(e.getBoundingClientRect().right))),
      cardGeomOk: [...document.querySelectorAll('#ordersList .order-card')].every((c) => c.getBoundingClientRect().height > 80)
    };
  });
  check('移动端 390：goods Playing 可见、倒计时在走（' + uiM.timer + '，' + uiM.timerLabel + '）、限时徽标可见、无横向滚动（docW=' + ov3.docW + '）', /^\d{2}:\d{2}$/.test(uiM.timer || '') && /限时|剩余/.test(uiM.timerLabel || '') && /限时/.test(uiM.badge || '') && ov3.docW <= ov3.iw + 1 && uiM.cardGeomOk, Object.assign({ ov: ov3, st: { status: st0.status, total: st0.totalOrders } }, uiM));
  check('移动端 390：goods Playing 条码审计——仅商品条码（nonGoodsBarcodeImgs=' + a3.nonGoodsBarcodeImgs + '、goodsBarcodeImgs=' + a3.goodsBarcodeImgs + '）、无空图/破图、无敏感文本泄漏', a3.nonGoodsBarcodeImgs === 0 && a3.goodsBarcodeImgs > 0 && a3.nonGoodsBarcodeSrcs.length === 0 && a3.emptySrcImgs === 0 && a3.noSrcImgs === 0 && (a3.badImgs || []).length === 0 && a3.innerLeak.length === 0, { nonGoods: a3.nonGoodsBarcodeImgs, goods: a3.goodsBarcodeImgs, empty: a3.emptySrcImgs, noSrc: a3.noSrcImgs, bad: (a3.badImgs || []).length, leak: a3.innerLeak });
  await scrollTop();
  await shot('mobile-goods-playing-390.png');
  const ab = await call(page, 'POST', `/PackSort/api/sessions/${sid}/abandon`, {});
  check('移动端测试局已 abandon（不残留 active）', ab.status === 200, { status: ab.status });

  /* mobile Finished: reopen timed-out sample via ?session= */
  await page.goto(BASE + '/PackSort?session=' + TIMED_OUT_SID);
  await waitUi(page, () => { const e = document.querySelector('#view-finished'); return e && !e.hidden && document.querySelector('#finishOrderList'); }, undefined, 12000);
  await sleep(900);
  const ov4 = await overflow();
  const fin = await page.evaluate(() => ({
    head: (document.querySelector('#finishHeadline, #finishTitle, .finish-title') || {}).innerText,
    badge: (document.querySelector('#finishTimedBadge') || {}).innerText.replace(/\s+/g, ' ').trim(),
    expiredRows: document.querySelectorAll('#finishOrderList .fot-row.is-expired').length,
    rows: document.querySelectorAll('#finishOrderList .fot-row').length,
    lb: (document.querySelector('#finishLbBody') || {}).innerText.replace(/\s+/g, ' ').trim().slice(0, 220),
    lbHidden: (() => { const e = document.querySelector('#finishLbPanel'); return e ? e.hidden : null; })()
  }));
  check('移动端 390：超时 Finished 呈现（徽章「' + fin.badge + '」、Expired 行 ' + fin.expiredRows + '/' + fin.rows + '、限时榜区 ' + (fin.lbHidden === false ? '显示' : '隐藏') + '）、无横向滚动（docW=' + ov4.docW + '）', /限时 5 分钟/.test(fin.badge || '') && fin.expiredRows >= 1 && fin.rows >= 8 && fin.lbHidden === false && ov4.docW <= ov4.iw + 1, Object.assign({ ov: ov4 }, fin));
  await scrollTop();
  await shot('mobile-timed-finished-390.png');
  await scrollToSel('#finishLbPanel', 90);
  await sleep(650);
  const ov5 = await overflow();
  check('移动端 390：Finished 限时榜区域无横向滚动（docW=' + ov5.docW + '）', ov5.docW <= ov5.iw + 1, ov5);
  await shot('mobile-timed-finished-lb-390.png');

  log('SUMMARY', 'passed=' + findings.checks.filter((c) => c.ok).length + ' failed=' + findings.checks.filter((c) => !c.ok).length + ' shots=' + findings.shots.length);
} catch (e) {
  log('FATAL', e && e.stack ? e.stack : String(e));
  findings.fatal = String((e && e.message) || e);
} finally {
  await save();
  process.exit(findings.failed || findings.fatal ? 1 : 0);
}
