/* Probe: is the 6th shift stat (事件奖励 / #statEventBonus) actually visible in the topbar at 1440 and 390? */
import { BASE, fs, sleep, getPage, call, getOverview, waitUi, waitImages, scrollTop, viewShot, ensureAdminLogin } from './lib.mjs';

const out = { at: new Date().toISOString() };
const page = await getPage(1440, 900);
try {
  await ensureAdminLogin(page);
  await page.goto(BASE + '/PackSort');
  await waitUi(page, () => document.querySelectorAll('#difficultyCards .diff-card').length >= 3, undefined, 20000);
  await sleep(700);
  let ov = await getOverview(page);
  if (ov && ov.activeSessionId && (ov.activeSessionStatus === 'Lobby' || ov.activeSessionStatus === 'Playing')) {
    out.leftover = { id: ov.activeSessionId, st: ov.activeSessionStatus, diff: ov.activeSessionDifficulty, mode: ov.activeSessionMaterialMode };
    await call(page, 'POST', `/PackSort/api/sessions/${ov.activeSessionId}/abandon`, {});
    await sleep(450);
    await page.goto(BASE + '/PackSort');
    await waitUi(page, () => document.querySelectorAll('#difficultyCards .diff-card').length >= 3, undefined, 16000);
    await sleep(700);
  }
  const cr = await call(page, 'POST', '/PackSort/api/sessions?difficulty=basic&materialMode=digital');
  const s = cr.data;
  out.create = { status: cr.status, sid: s.sessionId, difficulty: s.state && s.state.difficulty, mode: s.state && s.state.materialMode };
  // basic + digital session exists in Lobby -> refresh landing, click resume, then join via API and refresh into Playing.
  await page.goto(BASE + '/PackSort');
  await waitUi(page, () => { const b = document.querySelector('#resumeSlot [data-resume]'); return b && document.querySelectorAll('#difficultyCards .diff-card').length >= 3; }, undefined, 16000);
  await sleep(700);
  await page.evaluate(() => { const b = document.querySelector('#resumeSlot [data-resume]'); if (b) b.click(); });
  await waitUi(page, () => { const e = document.querySelector('#view-lobby'); return e && !e.hidden; }, undefined, 9000);
  await sleep(500);
  const jr = await call(page, 'POST', '/PackSort/api/scan/join', { roomCode: s.roomCode, key: s.scannerKey });
  out.join = { status: jr.status, ok: jr.data && jr.data.ok };
  await sleep(600);
  // reload lands on landing; resume via slot, then wait playing
  await page.goto(BASE + '/PackSort');
  await waitUi(page, () => { const b = document.querySelector('#resumeSlot [data-resume]'); return b && document.querySelectorAll('#difficultyCards .diff-card').length >= 3; }, undefined, 16000);
  await sleep(700);
  await page.evaluate(() => { const b = document.querySelector('#resumeSlot [data-resume]'); if (b) b.click(); });
  await waitUi(page, () => { const e = document.querySelector('#view-playing'); return e && !e.hidden && !!document.querySelector('#statEventBonus'); }, undefined, 12000);
  await sleep(900);
  await scrollTop(page);

  const measure = () => page.evaluate(() => {
    const r = (el) => {
      if (!el) return null;
      const b = el.getBoundingClientRect();
      const cs = getComputedStyle(el);
      return {
        x: Math.round(b.x), y: Math.round(b.y), w: Math.round(b.width), h: Math.round(b.height),
        display: cs.display, vis: cs.visibility, opacity: cs.opacity, fs: cs.fontSize,
        inViewport: b.width > 0 && b.height > 0 && b.right > 0 && b.left < innerWidth && b.bottom > 0 && b.top < innerHeight,
        text: (el.innerText || '').replace(/\s+/g, ' ').trim().slice(0, 40)
      };
    };
    const stats = [...document.querySelectorAll('.shift-stats .sstat')].map((el) => ({ id: el.id, ...r(el) }));
    const strip = document.querySelector('.shift-strip');
    const eb = document.querySelector('#statEventBonus');
    return {
      scrollY: Math.round(scrollY), innerW: innerWidth, docW: document.documentElement.scrollWidth,
      strip: r(strip), shiftLeft: r(document.querySelector('.shift-strip .shift-left')), statsWrap: r(document.querySelector('.shift-stats')),
      stats, statEventBonus: r(eb), statEventBonusHtml: eb ? eb.outerHTML.slice(0, 300) : null,
      parentHtml: eb && eb.parentElement ? eb.parentElement.outerHTML.replace(/\s+/g, ' ').slice(0, 1200) : null
    };
  });
  out.desktop = await measure();
  await viewShot(page, 'probe-topbar-1440.png');

  await page.cdp('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  await sleep(800);
  await scrollTop(page);
  out.mobile = await measure();
  await viewShot(page, 'probe-topbar-390.png');

  const ab = await call(page, 'POST', `/PackSort/api/sessions/${s.sessionId}/abandon`, {});
  out.abandon = { status: ab.status };
  const ov2 = await getOverview(page);
  out.after = { activeSessionId: ov2.activeSessionId, activeSessionStatus: ov2.activeSessionStatus };
} catch (e) {
  out.error = String((e && e.stack) || e).slice(0, 1200);
}
fs.writeFileSync('C:/Users/CSH/Desktop/1/scripts/pack-sort/e2e-r3-display/probe-topbar.json', JSON.stringify(out, null, 2));
console.log(JSON.stringify(out, null, 2));
process.exit(0);
