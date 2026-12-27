/* Round 3 display — landing / material mode / responsive visual QA (pure page checks, no session creation) */
const BASE = 'http://127.0.0.1:5088';
const SHOTS = 'C:/Users/CSH/Desktop/1/scripts/pack-sort/e2e-r3-display/shots/';
const fs = await import('node:fs');
fs.mkdirSync(SHOTS, { recursive: true });

const task = await useTaskSpace('pack-sort-r3-display');
const page = task.page('p1');
const vp = async (w, h) => page.cdp('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: w < 500 });
const sleep = (ms) => page.waitForTimeout(ms);
const clickSel = (sel) => page.evaluate((s) => { const el = document.querySelector(s); if (!el) throw new Error('missing ' + s); el.click(); }, sel);

async function fullShot(name) {
  const m = await page.evaluate(() => ({ w: document.documentElement.scrollWidth, h: document.documentElement.scrollHeight }));
  const shot = await page.cdp('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true, clip: { x: 0, y: 0, width: m.w, height: m.h, scale: 1 } });
  fs.writeFileSync(SHOTS + name, Buffer.from(shot.data, 'base64'));
  return name + ' ' + m.w + 'x' + m.h;
}
async function viewShot(name) {
  return await page.screenshot({ path: SHOTS + name });
}
async function scrollToSel(sel, offset) {
  await page.evaluate(({ sel, offset }) => {
    const el = document.querySelector(sel);
    if (!el) return;
    window.scrollTo({ top: Math.max(0, el.getBoundingClientRect().top + window.scrollY - (offset || 12)), behavior: 'instant' });
  }, { sel, offset });
  await sleep(450);
}
const LANDING_INFO = () => {
  const txt = (s) => { const e = document.querySelector(s); return e ? e.innerText.replace(/\s+/g, ' ').trim() : null; };
  const cards = [...document.querySelectorAll('#difficultyCards .diff-card')].map((c) => ({ code: c.getAttribute('data-diff'), cls: c.className }));
  const mm = [...document.querySelectorAll('#materialModeOptions [data-material-mode]')].map((c) => ({ mode: c.getAttribute('data-material-mode'), cls: c.className, checked: c.getAttribute('aria-checked') }));
  const rateGroups = [...document.querySelectorAll('#landingRates .rate-group')].map((g) => ({ head: (g.querySelector('.rate-group-head') || g).innerText.replace(/\s+/g, ' ').trim().slice(0, 70), rows: [...g.querySelectorAll('.rate-row')].map((r) => (r.querySelector('.rate-badge') || {}).innerText || '') }));
  return {
    vp: [window.innerWidth, window.innerHeight],
    doc: { w: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth },
    hero: { label: txt('#btnStartLabel'), note: txt('#heroDiffNote'), pieceSub: txt('#heroPieceSub'), ai: txt('#heroAiBadge'), vf: txt('#vfSpecCodes') + ' | ' + txt('#vfSpecCount'), eventBonus: txt('#heroEventBonus') },
    selected: cards.filter((c) => /is-selected/.test(c.cls)).map((c) => c.code),
    mm: mm.map((m) => m.mode + (m.checked === 'true' ? '*' : '')),
    summary: txt('#difficultySummary'),
    materialHint: txt('#materialModeHint'),
    rateGroups,
    penalty: txt('#landingPenaltyNote').slice(0, 200),
    badImgs: [...document.images].filter((i) => i.getAttribute('src') && i.complete && i.naturalWidth === 0).map((i) => i.getAttribute('src')).slice(0, 8),
  };
};
const CARD_INFO = () => [...document.querySelectorAll('#difficultyCards .diff-card')].map((c) => {
  const r = c.getBoundingClientRect();
  const hint = c.querySelector('.dc-hint');
  return { code: c.getAttribute('data-diff'), cls: c.className, l: Math.round(r.left), r: Math.round(r.right), w: Math.round(r.width), sw: c.scrollWidth, cw: c.clientWidth, hint: hint ? hint.scrollWidth + '/' + hint.clientWidth : null };
});

await vp(1440, 900);
await page.goto(BASE + '/PackSort');
await page.waitForFunction(() => document.querySelectorAll('#difficultyCards .diff-card').length === 3, undefined, { timeout: 20000 });
await page.waitForFunction(() => !document.querySelector('#view-landing').hidden, undefined, { timeout: 15000 });
await sleep(900);

// make deterministic selection: basic + digital
await clickSel('#materialModeOptions [data-material-mode="digital"]');
await sleep(300);
await clickSel('#difficultyCards .diff-card[data-diff="basic"]');
await sleep(450);
await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
await sleep(400);
console.log('SHOT full-1440', await fullShot('r3-01-landing-basic-1440-full.png'));
console.log('INFO basic', JSON.stringify(await page.evaluate(LANDING_INFO)));

await scrollToSel('#difficultySection', 8);
console.log('SHOT', await viewShot('r3-01-landing-basic-cards-1440.png'));

await clickSel('#difficultyCards .diff-card[data-diff="master"]');
await sleep(450);
console.log('INFO master', JSON.stringify(await page.evaluate(LANDING_INFO)));
await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
await sleep(400);
console.log('SHOT', await viewShot('r3-01-landing-master-top-1440.png'));

await scrollToSel('#materialModeSection', 70);
await clickSel('#materialModeOptions [data-material-mode="physical"]');
await sleep(450);
console.log('SHOT', await viewShot('r3-01-landing-master-physical-1440.png'));
console.log('INFO master-physical', JSON.stringify(await page.evaluate(LANDING_INFO)));
await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
await sleep(350);
console.log('SHOT', await viewShot('r3-01-landing-master-physical-top-1440.png'));

await scrollToSel('#landingRates', 130);
console.log('SHOT', await viewShot('r3-01-landing-master-rates-1440.png'));
await page.evaluate(() => window.scrollTo({ top: Math.round(document.querySelector('#historyBody').getBoundingClientRect().top + window.scrollY - 160), behavior: 'instant' }));
await sleep(400);
console.log('SHOT', await viewShot('r3-01-landing-master-history-1440.png'));

// back to advanced/digital
await scrollToSel('#materialModeSection', 70);
await clickSel('#materialModeOptions [data-material-mode="digital"]');
await sleep(300);
await clickSel('#difficultyCards .diff-card[data-diff="advanced"]');
await sleep(450);
console.log('INFO advanced-digital', JSON.stringify(await page.evaluate(LANDING_INFO)));
await scrollToSel('#materialModeSection', 70);
console.log('SHOT', await viewShot('r3-01-landing-advanced-digital-1440.png'));

// ---------- 390 ----------
await vp(390, 844);
await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
await sleep(700);
console.log('SHOT full-390', await fullShot('r3-01-landing-advanced-390-full.png'));
const overflowInfo = await page.evaluate(() => {
  const vw = window.innerWidth;
  const bad = [];
  const all = [...document.querySelectorAll('#view-landing *')].filter((el) => el.getClientRects().length);
  for (const el of all) {
    const r = el.getBoundingClientRect();
    if (r.width === 0 || r.height === 0) continue;
    if (r.right > vw + 1.5 || r.left < -1.5) {
      let p = el.parentElement, clipped = false;
      while (p && p !== document.body) {
        const cs = getComputedStyle(p);
        if (/(auto|scroll|hidden|clip)/.test(cs.overflowX) || cs.position === 'fixed') { clipped = true; break; }
        if (p.id === 'view-landing') break;
        p = p.parentElement;
      }
      if (!clipped) bad.push({ tag: el.tagName, cls: (el.className || '').toString().slice(0, 50), l: Math.round(r.left), r: Math.round(r.right) });
    }
  }
  return { sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth, bad: bad.slice(0, 12), badCount: bad.length };
});
console.log('OVERFLOW-390', JSON.stringify(overflowInfo));

await scrollToSel('#difficultyCards', 70);
console.log('SHOT', await viewShot('r3-01-landing-cards-390-a.png'));
await page.evaluate(() => window.scrollBy({ top: 540, behavior: 'instant' }));
await sleep(400);
console.log('SHOT', await viewShot('r3-01-landing-cards-390-b.png'));
console.log('CARDS-390', JSON.stringify(await page.evaluate(CARD_INFO)));
await page.evaluate(() => { const el = document.querySelector('#materialModeSection'); window.scrollTo({ top: el.getBoundingClientRect().top + window.scrollY - 20, behavior: 'instant' }); });
await sleep(450);
console.log('SHOT', await viewShot('r3-01-landing-material-390.png'));
console.log('MM-390 digital', JSON.stringify(await page.evaluate((() => [...document.querySelectorAll('#materialModeOptions [data-material-mode]')].map((el) => { const r = el.getBoundingClientRect(); return { mode: el.getAttribute('data-material-mode'), l: Math.round(r.left), r: Math.round(r.right), w: Math.round(r.width), sw: el.scrollWidth, cw: el.clientWidth, h: Math.round(r.height), sh: el.scrollHeight, ch: el.clientHeight }; })))));
await clickSel('#materialModeOptions [data-material-mode="physical"]');
await sleep(450);
console.log('SHOT', await viewShot('r3-01-landing-material-physical-390.png'));
await scrollToSel('#difficultyCards', 70);
await clickSel('#difficultyCards .diff-card[data-diff="master"]');
await sleep(450);
console.log('CARDS-390-master', JSON.stringify(await page.evaluate(CARD_INFO)));
await page.evaluate(() => { const el = document.querySelector('#materialModeSection'); window.scrollTo({ top: el.getBoundingClientRect().top + window.scrollY - 20, behavior: 'instant' }); });
await sleep(450);
console.log('SHOT', await viewShot('r3-01-landing-material-master-390.png'));
console.log('INFO 390-master-physical', JSON.stringify(await page.evaluate(LANDING_INFO)));

// rates at 390 (master 16 rows) — check overflow of badges & rows
await scrollToSel('#landingRates', 130);
await sleep(350);
console.log('SHOT', await viewShot('r3-01-landing-rates-390-a.png'));
await page.evaluate(() => window.scrollBy({ top: 560, behavior: 'instant' }));
await sleep(350);
console.log('SHOT', await viewShot('r3-01-landing-rates-390-b.png'));
console.log('RATES-390', JSON.stringify(await page.evaluate(() => {
  const vw = window.innerWidth;
  const rows = [...document.querySelectorAll('#landingRates .rate-row')];
  const groups = [...document.querySelectorAll('#landingRates .rate-group')].map((g) => ({ h: (g.querySelector('.rate-group-head') || {}).innerText.replace(/\s+/g, ' ').trim().slice(0, 40), sw: g.scrollWidth, cw: g.clientWidth, hgt: Math.round(g.getBoundingClientRect().height) }));
  const over = rows.map((r) => { const rr = r.getBoundingClientRect(); return { code: (r.querySelector('.rate-badge') || {}).innerText || '', l: Math.round(rr.left), r: Math.round(rr.right), sw: r.scrollWidth, cw: r.clientWidth }; }).filter((x) => x.r > vw + 1 || x.sw > x.cw + 1 || x.l < 0);
  const badges = [...document.querySelectorAll('#landingRates .rate-badge')].map((b) => { const r = b.getBoundingClientRect(); return { t: b.innerText.trim(), r: Math.round(r.right), sw: b.scrollWidth, cw: b.clientWidth }; }).filter((x) => x.r > vw + 1 || x.sw > x.cw + 1);
  return { sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth, rowCount: rows.length, groups, over, badges, penalty: document.querySelector('#landingPenaltyNote').innerText.replace(/\s+/g, ' ').trim().slice(0, 200) };
})));

// back to basic + digital for clean default state
await page.evaluate(() => { const el = document.querySelector('#materialModeSection'); window.scrollTo({ top: el.getBoundingClientRect().top + window.scrollY - 20, behavior: 'instant' }); });
await sleep(300);
await clickSel('#materialModeOptions [data-material-mode="digital"]');
await sleep(300);
await clickSel('#difficultyCards .diff-card[data-diff="basic"]');
await sleep(350);
await scrollToSel('#historyBody', 150);
console.log('SHOT', await viewShot('r3-01-landing-history-390.png'));
console.log('DONE landing');
