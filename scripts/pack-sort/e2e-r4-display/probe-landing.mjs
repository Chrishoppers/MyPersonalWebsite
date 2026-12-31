/* Read-only landing probe: rendering, R4 controls, leaderboard, overflow, console errors. Does not create sessions. */
import { BASE, SHOTS, fs, sleep, getPage, ensureAdminLogin, waitUi, audit, auditLayout, viewShot, fullShot, scrollTo, call, getOverview } from './lib.mjs';

const page = await getPage(1440, 900);
const errs = [];
const path0 = await ensureAdminLogin(page);
console.log('path after login:', path0);
await waitUi(page, () => document.querySelector('#view-landing') && !document.querySelector('#view-landing').hidden, undefined, 12000);
await sleep(1800);
const info = await page.evaluate(() => {
  const q = (s) => document.querySelector(s);
  const t = (s) => { const e = q(s); return e ? e.innerText.replace(/\s+/g, ' ').trim() : null; };
  return {
    title: document.title,
    landingHidden: q('#view-landing').hidden,
    views: ['landing', 'lobby', 'playing', 'finished'].map((v) => v + ':' + (q('#view-' + v) ? q('#view-' + v).hidden : 'missing')),
    diffCards: [...document.querySelectorAll('#difficultyCards .diff-card')].map((e) => ({ txt: e.innerText.replace(/\s+/g, ' ').trim().slice(0, 140), cls: e.className, code: e.getAttribute('data-diff') || e.getAttribute('data-difficulty') })),
    matOpts: [...document.querySelectorAll('#materialModeOptions .mm-opt')].map((e) => ({ txt: e.innerText.replace(/\s+/g, ' ').trim().slice(0, 100), cls: e.className, html: e.outerHTML.slice(0, 240) })),
    matHint: t('#materialModeHint'),
    timeOpts: [...document.querySelectorAll('#timeLimitOptions > *')].map((e) => ({ txt: e.innerText.replace(/\s+/g, ' ').trim().slice(0, 90), cls: e.className, html: e.outerHTML.slice(0, 200) })),
    timeHint: t('#timeLimitHint'),
    summary: t('#difficultySummary'),
    btnLabel: t('#btnStartLabel'),
    lbTabs: [...document.querySelectorAll('#leaderboardTabs > *')].map((e) => ({ txt: e.innerText.replace(/\s+/g, ' ').trim(), cls: e.className, time: e.getAttribute('data-lb-time') })),
    lbFilters: [...document.querySelectorAll('#leaderboardFilters > *')].map((e) => ({ txt: e.innerText.replace(/\s+/g, ' ').trim(), cls: e.className, d: e.getAttribute('data-lb-diff') })),
    lbSummary: t('#lbSummary'),
    lbRule: t('#leaderboardRule'),
    lbBody: (t('#leaderboardBody') || '').slice(0, 600),
    lbRows: [...document.querySelectorAll('#leaderboardBody .lb-row')].map((e) => e.innerText.replace(/\s+/g, ' ').trim().slice(0, 170)),
    historyRows: [...document.querySelectorAll('#historyBody .hist-row, #historyBody > *')].slice(0, 8).map((e) => e.innerText.replace(/\s+/g, ' ').trim().slice(0, 130)),
    historyCount: t('#historyCount'),
    ratesCount: document.querySelectorAll('#landingRates .rate-row').length,
    scrollW: document.documentElement.scrollWidth, innerW: window.innerWidth, scrollH: document.documentElement.scrollHeight
  };
});
console.log(JSON.stringify(info, null, 1));
const la = await auditLayout(page, 'landing-1440');
console.log('layout overflow:', la.overflowCount, JSON.stringify(la.overflow), 'docW', la.docW, 'timeOpts', JSON.stringify(la.timeOpts), 'matOpts', JSON.stringify(la.matOpts));
const a = await audit(page);
console.log('audit:', JSON.stringify(a));
await viewShot(page, 'probe-landing-1440.png');
await scrollTo(page, '#leaderboardSection', 'start', -70);
await sleep(500);
await viewShot(page, 'probe-leaderboard-1440.png');
console.log('ERRORS:', JSON.stringify(errs));
process.exit(0);
