/* Final read-only sanity: admin overview / landing landing state / no residual Lobby-or-Playing. Creates nothing. */
import { BASE, sleep, call } from './lib.mjs';
import fs from 'node:fs';
import path from 'node:path';
const DISPLAY_DIR = 'C:/Users/CSH/Desktop/1/scripts/pack-sort/e2e-r3-display';
const task = await useTaskSpace('pack-sort-r3-display');
const page = task.page('p1');
await page.cdp('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
await page.goto(BASE + '/PackSort');
await sleep(1600);
const ov = await call(page, 'GET', '/PackSort/api/overview');
const d = ov.data || {};
const out = {
  at: new Date().toISOString(),
  status: ov.status,
  activeSessionId: d.activeSessionId || null,
  activeSessionStatus: d.activeSessionStatus || null,
  activeSessionDifficulty: d.activeSessionDifficulty || null,
  activeSessionMaterialMode: d.activeSessionMaterialMode || null,
  totalRounds: d.totalRounds, totalNet: d.totalNet, totalEventBonus: d.totalEventBonus, totalEventCount: d.totalEventCount,
  recentFirst: (d.recentRounds || []).slice(0, 3).map((r) => ({ difficulty: r.difficulty, materialMode: r.materialMode, eventBonus: r.eventBonus, eventCount: r.eventCount, net: r.net, roundNo: r.roundNo })),
  roundsCount: (d.recentRounds || []).length,
};
const ui = await page.evaluate(() => {
  const vis = (sel) => { const e = document.querySelector(sel); return !!e && !e.hidden && e.getClientRects().length > 0; };
  const slot = document.querySelector('#resumeSlot');
  return {
    view: (document.querySelector('#view-landing') && !document.querySelector('#view-landing').hidden) ? 'landing' : 'other',
    resumeCardShown: !!(slot && slot.querySelector('.resume-card') && slot.getClientRects().length > 0),
    selectedDiff: (document.querySelector('#difficultyCards .diff-card.is-selected') || {}).getAttribute ? document.querySelector('#difficultyCards .diff-card.is-selected').getAttribute('data-diff') : null,
    selectedMat: (document.querySelector('#materialModeOptions .mm-opt.is-selected') || {}).getAttribute ? document.querySelector('#materialModeOptions .mm-opt.is-selected').getAttribute('data-material-mode') : null,
    historyRows: document.querySelectorAll('#historyBody .hist-row').length,
    historyFirst: (document.querySelector('#historyBody .hist-row') || {}).innerText ? document.querySelector('#historyBody .hist-row').innerText.replace(/\s+/g, ' ').trim().slice(0, 200) : null,
    heroEventBonus: (document.querySelector('#heroEventBonus') || {}).innerText || null,
    heroEventSub: (document.querySelector('#heroEventSub') || {}).innerText || null,
    startLabel: (document.querySelector('#btnStartLabel') || {}).innerText || null,
    vfCodes: (document.querySelector('#vfSpecCodes') || {}).innerText || null,
  };
});
out.ui = ui;
out.docW = await page.evaluate(() => ({ doc: document.documentElement.scrollWidth, vw: innerWidth, overflowX: getComputedStyle(document.documentElement).overflowX || getComputedStyle(document.body).overflowX }));
await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
await sleep(300);
await page.screenshot({ path: path.join(DISPLAY_DIR, 'shots', 'r3-final-landing-top-1440.png') });
await page.evaluate(() => { const h = document.querySelector('#historyBody'); if (h) { const y = h.getBoundingClientRect().top + window.scrollY - 120; window.scrollTo({ top: y, behavior: 'instant' }); } });
await sleep(500);
await page.screenshot({ path: path.join(DISPLAY_DIR, 'shots', 'r3-final-landing-history-1440.png') });
fs.writeFileSync(path.join(DISPLAY_DIR, 'final-state.json'), JSON.stringify(out, null, 1));
console.log(JSON.stringify(out, null, 1));
process.exit(0);
