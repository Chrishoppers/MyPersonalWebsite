/* R4 display E2E — Landing (1440×900): 108 goods / 3 material modes / 3 time limits / leaderboard / history / layout. */
import { BASE, SHOTS, sleep, call, getOverview, waitUi, waitImages, viewShot, fullShot, ensureAdminLogin, getPage, scrollTo, scrollTop, audit } from './lib.mjs';
import { makeChecker, readLandingState, selectLanding, readLb, waitLbSettled, compareLeaderboard } from './r4help.mjs';

const tag = 'r4-landing-1440';
const { findings, log, check, save } = makeChecker(tag);
const page = await getPage(1440, 900);
const shot = async (name) => { await waitImages(page, 4000); await viewShot(page, name); findings.shots.push(name); return name; };
const j = (x) => JSON.stringify(x);
const clickSel = async (sel) => { const ok = await page.evaluate((s) => { const e = document.querySelector(s); if (e) { e.click(); return true; } return false; }, sel); await sleep(90); return ok; };

try {
  await ensureAdminLogin(page);
  await waitUi(page, () => { const e = document.querySelector('#view-landing'); return e && !e.hidden && document.querySelectorAll('#difficultyCards .diff-card').length >= 3; }, undefined, 25000);
  await sleep(1200);
  let st = await readLandingState(page);
  check('landing is the visible view', st.view === 'landing', st.view);
  const ovRes = await call(page, 'GET', '/PackSort/api/overview');
  const ov = ovRes.data || {};
  const D = {}; (ov.difficulties || []).forEach((d) => { D[d.code] = d; });
  findings.api = {
    difficulties: (ov.difficulties || []).map((d) => ({ code: d.code, name: d.name || d.displayName, itemCount: d.itemCount, timedOrderTarget: d.timedOrderTarget, ordersPerRound: d.ordersPerRound, specCount: d.specCount, labelCount: d.labelCount, unlock: d.unlocked })),
    active: ov.activeSessionId || null, activeStatus: ov.activeSessionStatus || null,
    recentRounds: (ov.recentRounds || []).slice(0, 3), historyCount: (ov.history || {}).totalRounds
  };
  check('overview.difficulties has 3 tiers with itemCount 36/73/108', D.basic && D.advanced && D.master && D.basic.itemCount === 36 && D.advanced.itemCount === 73 && D.master.itemCount === 108, j(findings.api.difficulties));
  check('overview.difficulties timedOrderTarget 24/30/36', D.basic.timedOrderTarget === 24 && D.advanced.timedOrderTarget === 30 && D.master.timedOrderTarget === 36, j(findings.api.difficulties));
  check('overview.difficulties counts: specs 8/12/16, labels 10/16/24', D.basic.specCount === 8 && D.advanced.specCount === 12 && D.master.specCount === 16 && D.basic.labelCount === 10 && D.advanced.labelCount === 16 && D.master.labelCount === 24, j(findings.api.difficulties));

  // ---------- A. three material modes ----------
  check('material mode: exactly 3 options (digital / physical / goods)', st.modeOpts.length === 3 && ['digital', 'physical', 'goods'].every((m) => st.modeOpts.some((o) => o.v === m)), st.modeOpts);
  findings.modeOpts = st.modeOpts;
  const goodsOpt = st.modeOpts.find((o) => o.v === 'goods') || { txt: '' };
  check('goods option copy: 仅商品条码 / 只显示每单的商品条码', /仅商品条码/.test(goodsOpt.txt) && /只显示每单的商品条码|只显示商品条码|其他码不显示/.test(goodsOpt.txt), goodsOpt.txt);
  const modeExpect = { digital: ['数字物料', '数字物料'], physical: ['实体物料', '实体物料'], goods: ['仅商品条码', '仅商品条码'] };
  for (const m of ['digital', 'physical', 'goods']) {
    await selectLanding(page, { mode: m, diff: 'basic', tl: 0 });
    st = await readLandingState(page);
    const optTxt = (st.modeOpts.find((o) => o.v === m) || {}).txt || '';
    const ok = st.modeSelected.length === 1 && st.modeSelected[0] === m && optTxt.includes(modeExpect[m][0]) && (st.summary || '').includes(modeExpect[m][1]) && (st.btnLabel || '').indexOf('限时') < 0;
    check('material ' + m + ': selected, summary & button reflect it (untimed)', ok, { sel: st.modeSelected, optTxt, summary: st.summary, btn: st.btnLabel });
    if (m === 'goods') findings.goodsLanding = { summary: st.summary, btnLabel: st.btnLabel, heroNote: st.heroNote, materialHint: st.materialHint, heroBadges: st.heroBadges, modeOpt: (st.modeOpts.find((o) => o.v === 'goods') || {}).txt };
    if (m === 'digital') { check('digital landing: no OrderSheet link', st.orderSheetLinks.length === 0, st.orderSheetLinks); }
    if (m === 'physical') { check('physical landing: no OrderSheet link', st.orderSheetLinks.length === 0, st.orderSheetLinks); findings.physicalLanding = { summary: st.summary, btnLabel: st.btnLabel, materialHint: st.materialHint }; }
    if (m === 'goods') { check('goods landing: no OrderSheet link', st.orderSheetLinks.length === 0, st.orderSheetLinks); }
  }

  // ---------- B. time limits & dynamic targets ----------
  const timeCases = [
    { diff: 'basic', tl: 0, target: null, orders: 6, specs: 8, specTxt: '8 种包装规格', parts: ['基础班', '数字物料', '每局 6 单'], btn: ['基础班'], timedHidden: true },
    { diff: 'basic', tl: 5, target: 24, specs: 8, specTxt: '8 种包装规格', parts: ['基础班', '数字物料', '限时 5 分钟 · 目标 24 单'], btn: ['限时 5 分钟'] },
    { diff: 'basic', tl: 10, target: 24, specs: 8, specTxt: '8 种包装规格', parts: ['基础班', '数字物料', '限时 10 分钟 · 目标 24 单'], btn: ['限时 10 分钟'] },
    { diff: 'advanced', tl: 10, target: 30, specs: 12, specTxt: '12 种包装规格', parts: ['进阶班', '数字物料', '限时 10 分钟 · 目标 30 单'], btn: ['进阶班', '限时 10 分钟'] },
    { diff: 'master', tl: 5, target: 36, specs: 16, specTxt: '16 种包装规格', parts: ['大师班', '数字物料', '限时 5 分钟 · 目标 36 单'], btn: ['大师班', '限时 5 分钟'], heroPieceSub: '16 档箱型' },
    { diff: 'advanced', tl: 0, target: null, orders: 8, specs: 12, specTxt: '12 种包装规格', parts: ['进阶班', '数字物料', '每局 8 单'], btn: ['进阶班'], timedHidden: true },
    { diff: 'master', tl: 0, target: null, orders: 10, specs: 16, specTxt: '16 种包装规格', parts: ['大师班', '数字物料', '每局 10 单'], btn: ['大师班'], timedHidden: true, heroPieceSub: '16 档箱型' },
    { diff: 'basic', tl: 0, target: null, orders: 6, specs: 8, specTxt: '8 种包装规格', parts: ['基础班', '数字物料', '每局 6 单'], btn: ['基础班'], timedHidden: true }
  ];
  const timeRows = [];
  for (const c of timeCases) {
    await selectLanding(page, { mode: 'digital', diff: c.diff, tl: c.tl });
    st = await readLandingState(page);
    const wantBadge = c.target ? ('限时 ' + c.tl + ' 分钟 · 目标 ' + c.target + ' 单') : null;
    const row = { diff: c.diff, tl: c.tl, sel: { diff: st.diffSelected, tl: st.tlSelected }, summary: st.summary, btn: st.btnLabel, heroTimedBadge: st.heroTimedBadge, heroTimedHidden: st.heroTimedHidden, heroNote: st.heroNote, vfSpecCount: st.vfSpecCount, vfSpecCodes: st.vfSpecCodes, heroPieceSub: st.heroPieceSub };
    timeRows.push(row);
    const problems = [];
    if (!(st.diffSelected.length === 1 && st.diffSelected[0] === c.diff)) problems.push('diff sel ' + j(st.diffSelected));
    if (!(st.tlSelected.length === 1 && st.tlSelected[0] === String(c.tl))) problems.push('tl sel ' + j(st.tlSelected));
    for (const p of c.parts) if (!(st.summary || '').includes(p)) problems.push('summary missing ' + p);
    for (const p of c.btn) if (!(st.btnLabel || '').includes(p)) problems.push('btn missing ' + p);
    if (c.timedHidden) { if (st.heroTimedHidden !== true) problems.push('heroTimedBadge should be hidden'); if ((st.btnLabel || '').includes('限时')) problems.push('untimed btn mentions 限时: ' + st.btnLabel); }
    else { if (st.heroTimedHidden === true || st.heroTimedBadge !== wantBadge) problems.push('heroTimedBadge=' + j(st.heroTimedBadge)); if (!(st.btnLabel || '').includes('限时 ' + c.tl + ' 分钟')) problems.push('btn missing 限时 text: ' + st.btnLabel); }
    if (st.vfSpecCount !== c.specTxt) problems.push('vfSpecCount=' + j(st.vfSpecCount));
    if (c.heroPieceSub && !(st.heroPieceSub || '').includes(c.heroPieceSub)) problems.push('heroPieceSub=' + j(st.heroPieceSub));
    check('time/difficulty case ' + c.diff + ' tl=' + c.tl + ' → target ' + c.target + ' / specs ' + c.specs, problems.length === 0, { problems, row });
  }
  findings.timeRows = timeRows;

  // stale copy + per-difficulty card texts
  await selectLanding(page, { mode: 'goods', diff: 'basic', tl: 5 });
  st = await readLandingState(page);
  const bodyText = await page.evaluate(() => document.body.innerText.replace(/\s+/g, ' '));
  const stale = (bodyText.match(/六种包装规格|六档箱型|6 档箱型|24 张物料|27 件|27 种|8 档规格|10 档规格|12 档规格/g) || []);
  check('landing has no stale R3 copy (六种包装规格 / 6 档箱型 / 24 张物料 / 27 件 …)', stale.length === 0, stale);
  const expectCards = { basic: ['基础班', '36', '8', '10', '24'], advanced: ['进阶班', '73', '12', '16', '30'], master: ['大师班', '108', '16', '24', '36'] };
  const cardProblems = [];
  for (const code of ['basic', 'advanced', 'master']) {
    const c = st.diffCards.find((x) => x.diff === code) || { txt: '' };
    for (const k of expectCards[code]) if (!c.txt.includes(k)) cardProblems.push(code + ' card missing ' + k);
  }
  check('three difficulty cards show dynamic counts (goods 36/73/108, specs 8/12/16, labels 10/16/24, timed target 24/30/36)', cardProblems.length === 0, { problems: cardProblems, cards: st.diffCards.map((c) => c.txt.slice(0, 240)) });
  findings.cardTexts = st.diffCards.map((c) => ({ diff: c.diff, txt: c.txt }));
  check('goods+5min basic selected: summary "仅商品条码" + "限时 5 分钟 · 目标 24 单" + btn "基础班 · 限时 5 分钟"', /仅商品条码/.test(st.summary || '') && /限时 5 分钟 · 目标 24 单/.test(st.summary || '') && /基础班 · 限时 5 分钟/.test(st.btnLabel || ''), { summary: st.summary, btn: st.btnLabel });
  check('sound toggle labelled 音效与语音', /音效与语音/.test(st.sound.title || ''), st.sound);
  findings.landingState = st;

  // ---------- C. screenshots ----------
  await scrollTop(page); await sleep(350);
  await shot('landing-goods-time-1440.png');
  await page.evaluate(() => { const e = document.querySelector('#difficultySection'); window.scrollTo(0, e.getBoundingClientRect().top + window.scrollY - 78); }); await sleep(450);
  await shot('landing-difficulty-cards-1440.png');
  await page.evaluate(() => { const e = document.querySelector('#difficultyCards'); window.scrollTo(0, e.getBoundingClientRect().top + window.scrollY - 88); }); await sleep(450);
  await shot('landing-selectors-goods-time-1440.png');

  // ---------- D. leaderboard matrix vs API ----------
  await page.evaluate(() => { const e = document.querySelector('#leaderboardSection'); if (e) window.scrollTo(0, e.getBoundingClientRect().top + window.scrollY - 84); });
  await sleep(600);
  const lbAll = {};
  const combos = [{ t: 5, d: 'all' }, { t: 10, d: 'all' }, { t: 10, d: 'basic' }, { t: 10, d: 'advanced' }, { t: 10, d: 'master' }, { t: 5, d: 'master' }, { t: 5, d: 'basic' }, { t: 5, d: 'all' }];
  let curT = '5', curD = 'all';
  for (const cb of combos) {
    if (String(cb.t) !== curT) { await clickSel('#leaderboardTabs [data-lb-time="' + cb.t + '"]'); curT = String(cb.t); }
    if (cb.d !== curD) { await clickSel('#leaderboardFilters [data-lb-diff="' + cb.d + '"]'); curD = cb.d; }
    await sleep(140);
    const r = await compareLeaderboard(page, cb.t, cb.d, check, 'ui ' + cb.t + 'min/' + cb.d);
    lbAll[cb.t + '/' + cb.d] = { total: r.total, myRank: r.myRank, rows: r.rows.map((x) => ({ rank: x.rank, sid: x.sessionId, player: x.player, isMe: x.isMe, net: x.net, orders: x.completedOrders + '/' + x.totalOrders, timedOut: x.timedOut, grade: x.grade, base: x.difficulty })) };
    if (cb.t === 5 && cb.d === 'all') {
      const ui = r.ui;
      check('leaderboard 5/all: rows carry player/net/orders/extra/duration text', r.rows.length === 0 || (ui.rows.every((u) => u.player && u.net && u.orders && /^¥/.test(u.net) && u.extra && u.dur)), ui.rows.map((u) => ({ player: u.player, net: u.net, orders: u.orders, extra: u.extra, dur: u.dur })));
      check('leaderboard 5/all: top-3 rows styled is-top1/2/3 (gold/silver/bronze)', r.rows.every((x, i) => i >= 3 || new RegExp('is-top' + (i + 1) + '\\b').test(ui.rows[i].cls)), ui.rows.map((u) => u.rank + ':' + u.cls));
    }
  }
  findings.leaderboard = { api: lbAll, rule: ov.leaderboardRule || null };

  // loading state (CDP latency) — non-blocking
  let loadingEvidence = { attempted: false };
  try {
    await page.cdp('Network.enable');
    await page.cdp('Network.emulateNetworkConditions', { offline: false, latency: 520, downloadThroughput: -1, uploadThroughput: -1 });
    loadingEvidence.attempted = true;
    await clickSel('#leaderboardTabs [data-lb-time="10"]');
    await sleep(200);
    const during = await readLb(page);
    loadingEvidence.during = { stateCls: during.stateCls, state: during.state, summary: during.summary, rows: during.rows.length, tabActive: during.tabActive };
    await page.cdp('Network.emulateNetworkConditions', { offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
    await sleep(900);
    const afterCmp = await compareLeaderboard(page, 10, 'all', check, 'after slow request 10min/all');
    loadingEvidence.after = { stateCls: afterCmp.ui.stateCls, summary: afterCmp.ui.summary, rows: afterCmp.ui.rows.length, tabActive: afterCmp.ui.tabActive, apiRows: afterCmp.rows.length };
    check('leaderboard loading state shows while request in flight (is-loading, no stale rows)', !!(during.stateCls && /is-loading/.test(during.stateCls)) && during.rows.length === 0, loadingEvidence.during);
    check('leaderboard recovers after slow request (10min/all rows == API)', afterCmp.problems.length === 0, loadingEvidence.after);
    curT = '10'; curD = 'all';
  } catch (e) {
    loadingEvidence.error = String(e && e.message || e).slice(0, 200);
    findings.notes.loadingProbe = 'CDP latency emulation unavailable: ' + loadingEvidence.error;
    log('loading probe skipped:', loadingEvidence.error);
    try { await page.cdp('Network.emulateNetworkConditions', { offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1 }); } catch (e2) {}
  }
  findings.notes.loadingEvidence = loadingEvidence;

  // request failure → degraded empty state, landing stays usable; then recover by retrying
  let failEvidence = { attempted: false };
  try {
    await page.evaluate(() => {
      if (!window.__r4lbOrigGet) { window.__r4lbOrigGet = PS.apiGet.bind(PS); }
      PS.apiGet = function (p, o) { if (window.__r4lbFail && /\/leaderboard/.test(String(p))) { var err = new Error('simulated leaderboard failure'); return Promise.reject(err); } return window.__r4lbOrigGet(p, o); };
      window.__r4lbFail = true;
    });
    // currently 10/all settled; click 5 to trigger refresh with simulated failure
    await clickSel('#leaderboardTabs [data-lb-time="5"]');
    let errUi = null; const t0 = Date.now();
    while (Date.now() - t0 < 5000) { const u = await readLb(page); if (u.stateCls && /is-error/.test(u.stateCls)) { errUi = u; break; } await sleep(120); }
    failEvidence.attempted = true;
    failEvidence.ui = errUi ? { stateCls: errUi.stateCls, state: errUi.state, summary: errUi.summary, rows: errUi.rows.length } : null;
    const stillLanding = await page.evaluate(() => ({ landingVisible: (() => { const e = document.querySelector('#view-landing'); return !!(e && !e.hidden); })(), cards: document.querySelectorAll('#difficultyCards .diff-card').length, btnStart: (() => { const e = document.querySelector('#btnStart'); return !!(e && e.getClientRects().length && !e.disabled); })(), errorVisible: !!document.querySelector('#leaderboardSection .lb-state.is-error') }));
    failEvidence.landing = stillLanding;
    check('leaderboard failure → degraded error state (lb-state.is-error, no rows, summary 暂时无法读取), landing unaffected', !!errUi && errUi.rows.length === 0 && /暂时无法读取/.test(errUi.state || '') && /暂时无法读取/.test(errUi.summary || '') && stillLanding.landingVisible && stillLanding.cards === 3 && stillLanding.btnStart, failEvidence);
    await shot('landing-leaderboard-error-1440.png');
    await page.evaluate(() => { window.__r4lbFail = false; });
    // recover: switch 10 then back 5
    await clickSel('#leaderboardTabs [data-lb-time="10"]'); await sleep(650);
    await clickSel('#leaderboardTabs [data-lb-time="5"]'); await sleep(300);
    const rec = await waitLbSettled(page, 7000);
    failEvidence.recovered = { stateCls: rec.stateCls, summary: rec.summary, rows: rec.rows.length, tabActive: rec.tabActive };
    check('leaderboard recovers from failure to 5min/all data', rec.tabActive[0] === '5' && rec.rows.length === (lbAll['5/all'].rows.length) && !/is-error|is-loading/.test(rec.stateCls || ''), failEvidence.recovered);
    curT = '5'; curD = 'all';
  } catch (e) {
    failEvidence.error = String(e && e.message || e).slice(0, 240);
    findings.notes.failProbe = 'leaderboard failure probe error: ' + failEvidence.error;
    log('failure probe error:', failEvidence.error);
  }
  findings.notes.failEvidence = failEvidence;

  // final 5/all screenshot
  await page.evaluate(() => { const e = document.querySelector('#leaderboardSection'); if (e) window.scrollTo(0, e.getBoundingClientRect().top + window.scrollY - 84); });
  await sleep(450);
  await shot('landing-leaderboard-1440.png');
  // full page
  try { await scrollTop(page); await sleep(300); const f = 'landing-full-1440.png'; await fullShot(page, f); findings.shots.push(f); } catch (e) { findings.notes.fullShot = String(e && e.message || e); }

  // ---------- E. history ----------
  await page.evaluate(() => { const e = document.querySelector('#historyBody'); if (e) window.scrollTo(0, e.getBoundingClientRect().top + window.scrollY - 130); });
  await sleep(500);
  await shot('landing-history-1440.png');
  const hist = await page.evaluate(() => ({
    count: (() => { const e = document.querySelector('#historyCount'); return e ? e.innerText.replace(/\s+/g, ' ').trim() : null; })(),
    rows: [...document.querySelectorAll('#historyBody .hist-row')].map((e) => ({ diff: e.getAttribute('data-diff'), mode: e.getAttribute('data-mode'), txt: e.innerText.replace(/\s+/g, ' ').trim().slice(0, 340), timed: (() => { const t = e.querySelector('.hist-timed'); return t ? t.innerText.trim() : null; })(), timeout: (() => { const t = e.querySelector('.hist-timeout'); return t ? t.innerText.trim() : null; })() }))
  }));
  findings.history = hist;
  const recent = ov.recentRounds || [];
  const histProblems = [];
  if (hist.rows.length !== Math.min(recent.length, 8)) histProblems.push('row count ' + hist.rows.length + ' vs recent ' + recent.length);
  if (hist.count && !hist.count.includes(String(recent.length))) histProblems.push('count=' + hist.count + ' vs ' + recent.length);
  recent.slice(0, 8).forEach((r, i) => {
    const u = hist.rows[i]; if (!u) { histProblems.push('missing row ' + i); return; }
    if (!!u.timed !== ((r.timeLimitMinutes || 0) > 0)) histProblems.push('row ' + i + ' timed badge mismatch');
    if ((r.timeLimitMinutes || 0) > 0 && !(u.txt.includes('限时 ' + r.timeLimitMinutes + ' 分钟'))) histProblems.push('row ' + i + ' missing 限时 ' + r.timeLimitMinutes + ' 分钟 text');
    if (!!u.timeout !== !!r.timedOut) histProblems.push('row ' + i + ' timeout badge mismatch');
    if (r.timedOut && !(u.txt.includes('超时'))) histProblems.push('row ' + i + ' missing 超时 text');
  });
  const timedRows = hist.rows.filter((r) => r.timed).length, timeoutRows = hist.rows.filter((r) => r.timeout).length;
  check('history rows match overview.recentRounds (timed badge 限时 N 分钟 / 超时 sub-tag); timed=' + timedRows + ' timeout=' + timeoutRows + ' of ' + hist.rows.length, histProblems.length === 0, { problems: histProblems, count: hist.count, rows: hist.rows.map((r) => ({ diff: r.diff, mode: r.mode, timed: r.timed, timeout: r.timeout, txt: r.txt.slice(0, 150) })) });

  // ---------- F. layout 1440 ----------
  await scrollTop(page); await sleep(300);
  const lay = await page.evaluate(() => {
    const vw = window.innerWidth;
    const out = { vw, docW: document.documentElement.scrollWidth, bodyW: document.body.scrollWidth };
    const bad = [];
    document.querySelectorAll('#view-landing *').forEach((e) => {
      const r = e.getBoundingClientRect(); if (!r.width || !r.height) return;
      if (r.right > vw + 1.5 || r.left < -1.5) { bad.push((e.id ? '#' + e.id : '') + '.' + String(e.className || '').split(' ').slice(0, 2).join('.') + ' ' + Math.round(r.left) + '→' + Math.round(r.right)); }
    });
    out.overflowEls = bad.slice(0, 14); out.overflowCount = bad.length;
    return out;
  });
  findings.layout1440 = lay;
  check('landing 1440: no horizontal overflow (scrollWidth <= innerWidth+1)', lay.docW <= lay.vw + 1 && lay.bodyW <= lay.vw + 1, lay);
  check('landing 1440: no visible element extends beyond viewport', lay.overflowCount === 0, lay.overflowEls);

  findings.extra = { hasActiveSession: !!ov.activeSessionId, audit: await audit(page).catch(() => null) };
  const f = save({ notes: findings.notes });
  console.log('LANDING_DONE ' + JSON.stringify({ passed: f.passed, failed: f.failed, checks: f.checks.filter((c) => !c.ok).map((c) => c.name) }));
} catch (e) {
  findings.error = String(e && e.stack || e).slice(0, 1200);
  log('ERROR', findings.error);
  try { await shot('landing-error-state-1440.png'); } catch (e2) {}
  const f = save();
  console.log('LANDING_DONE_WITH_ERROR ' + JSON.stringify({ passed: f.passed, failed: f.failed, error: findings.error.slice(0, 300) }));
}
process.exit(0);
