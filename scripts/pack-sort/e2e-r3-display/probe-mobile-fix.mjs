/* Probe: 390 layout audit after excluding aria-hidden hero decorations; test showing "AI 调度" label in mobile topbar. */
import { BASE, fs, sleep, getPage, call, getOverview, waitUi, scrollTop, viewShot, ensureAdminLogin, auditLayout } from './lib.mjs';

const out = { at: new Date().toISOString() };
const page = await getPage(390, 844);
try {
  await ensureAdminLogin(page);
  await page.goto(BASE + '/PackSort');
  await waitUi(page, () => document.querySelectorAll('#difficultyCards .diff-card').length >= 3, undefined, 20000);
  await sleep(700);
  let ov = await getOverview(page);
  if (ov && ov.activeSessionId && (ov.activeSessionStatus === 'Lobby' || ov.activeSessionStatus === 'Playing')) {
    await call(page, 'POST', `/PackSort/api/sessions/${ov.activeSessionId}/abandon`, {});
    await sleep(400);
    await page.goto(BASE + '/PackSort');
    await waitUi(page, () => document.querySelectorAll('#difficultyCards .diff-card').length >= 3, undefined, 16000);
    await sleep(700);
  }
  const la = await auditLayout(page, 'landing');
  out.landing = { vw: la.vw, docW: la.docW, bodyW: la.bodyW, overflowCount: la.overflowCount, overflow: la.overflow, diffCards: la.diffCards, rateRows: la.rateRows.length };
  await viewShot(page, 'probe-landing-390-after-audit-fix.png');

  const cr = await call(page, 'POST', '/PackSort/api/sessions?difficulty=basic&materialMode=digital');
  const s = cr.data;
  out.create = { status: cr.status, sid: s.sessionId };
  await page.goto(BASE + '/PackSort');
  await waitUi(page, () => { const b = document.querySelector('#resumeSlot [data-resume]'); return b && document.querySelectorAll('#difficultyCards .diff-card').length >= 3; }, undefined, 16000);
  await sleep(600);
  await page.evaluate(() => { const b = document.querySelector('#resumeSlot [data-resume]'); if (b) b.click(); });
  await waitUi(page, () => { const e = document.querySelector('#view-lobby'); return e && !e.hidden; }, undefined, 9000);
  await sleep(500);
  const jr = await call(page, 'POST', '/PackSort/api/scan/join', { roomCode: s.roomCode, key: s.scannerKey });
  out.join = { status: jr.status, ok: jr.data && jr.data.ok };
  await sleep(600);
  await page.goto(BASE + '/PackSort');
  await waitUi(page, () => { const b = document.querySelector('#resumeSlot [data-resume]'); return b && document.querySelectorAll('#difficultyCards .diff-card').length >= 3; }, undefined, 16000);
  await sleep(600);
  await page.evaluate(() => { const b = document.querySelector('#resumeSlot [data-resume]'); if (b) b.click(); });
  await waitUi(page, () => { const e = document.querySelector('#view-playing'); return e && !e.hidden && !!document.querySelector('#statEventBonus'); }, undefined, 12000);
  await sleep(900);
  await scrollTop(page);

  const measure = () => page.evaluate(() => {
    const r = (el) => { if (!el) return null; const b = el.getBoundingClientRect(); return { x: Math.round(b.x), y: Math.round(b.y), w: Math.round(b.width), h: Math.round(b.height), r: Math.round(b.right), bottom: Math.round(b.bottom) }; };
    const badge = document.querySelector('#shiftAiBadge');
    return {
      innerW: innerWidth, docW: document.documentElement.scrollWidth, scrollW: document.documentElement.scrollWidth,
      badgeText: badge ? badge.innerText.replace(/\s+/g, ' ').trim() : null,
      badgeTitle: badge ? badge.getAttribute('title') : null,
      badgeAria: badge ? badge.getAttribute('aria-label') : null,
      badge: r(badge), title: r(document.querySelector('.shift-strip .shift-title')), strip: r(document.querySelector('.shift-strip')),
      stats: r(document.querySelector('.shift-stats')), aiK: badge ? (() => { const k = badge.querySelector('.ai-badge-k'); return k ? getComputedStyle(k).display : 'none-el'; })() : null,
      kRects: badge && badge.querySelector('.ai-badge-k') ? r(badge.querySelector('.ai-badge-k')) : null
    };
  });
  out.playing_before = await measure();
  out.audit_before = await auditLayout(page, 'playing');
  await viewShot(page, 'probe-ai-390-before.png');

  // 试验：在 390 显示 "AI 调度" 标签文字（紧凑排版）
  await page.evaluate(() => {
    const st = document.createElement('style'); st.id = 'probeAiStyle';
    st.textContent = '.ai-badge-k{display:inline !important;font-size:7.5px !important;letter-spacing:.03em !important;}.ai-badge{gap:3px !important;padding:2px 6px 2px 5px !important;}';
    document.head.appendChild(st);
  });
  await sleep(600);
  out.playing_after = await measure();
  out.audit_after = await auditLayout(page, 'playing');
  await viewShot(page, 'probe-ai-390-after-label.png');

  const ab = await call(page, 'POST', `/PackSort/api/sessions/${s.sessionId}/abandon`, {});
  out.abandon = ab.status;
  const ov2 = await getOverview(page);
  out.after = { activeSessionId: ov2.activeSessionId, activeSessionStatus: ov2.activeSessionStatus };
} catch (e) {
  out.error = String((e && e.stack) || e).slice(0, 1500);
}
fs.writeFileSync('C:/Users/CSH/Desktop/1/scripts/pack-sort/e2e-r3-display/probe-mobile-fix.json', JSON.stringify(out, null, 2));
console.log(JSON.stringify(out, null, 2));
process.exit(0);
