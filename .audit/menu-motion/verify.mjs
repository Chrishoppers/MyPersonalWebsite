const task = await useTaskSpace('chris-hopper-menu-motion');
const page = task.page('p1');
const shots = 'C:/Users/CSH/Desktop/1/.audit/menu-motion';
const BASE = 'http://127.0.0.1:5095/?motion=verify';

const state = () => page.evaluate(() => {
  const burger = document.querySelector('.eui-burger');
  const nav = document.querySelector('#primaryNav');
  const cs = getComputedStyle(nav);
  const r = nav.getBoundingClientRect();
  return {
    ariaExpanded: burger.getAttribute('aria-expanded'),
    ariaLabel: burger.getAttribute('aria-label'),
    burgerOpen: burger.classList.contains('is-open'),
    navShown: nav.classList.contains('show'),
    display: cs.display, visibility: cs.visibility, opacity: cs.opacity, pointerEvents: cs.pointerEvents,
    transform: cs.transform === 'none' ? 'none' : cs.transform.split(', ').slice(0, 2).join(',')[0] === 'matrix' ? cs.transform : cs.transform,
    transition: cs.transition,
    rect: [r.x, r.y, r.width, r.height].map(v => Math.round(v * 100) / 100),
    docWidth: document.documentElement.scrollWidth, innerWidth,
    active: document.activeElement && document.activeElement.className,
  };
});

const sampleToggle = async () => page.evaluate(async () => {
  const burger = document.querySelector('.eui-burger');
  const nav = document.querySelector('#primaryNav');
  const out = [];
  const t0 = performance.now();
  burger.click();
  let prev = '';
  for (let i = 0; i < 60; i++) {
    await new Promise(r => requestAnimationFrame(r));
    const cs = getComputedStyle(nav);
    const sig = cs.visibility + '|' + cs.opacity + '|' + cs.transform + '|' + cs.pointerEvents;
    if (sig !== prev || i === 0) {
      out.push({ t: Math.round(performance.now() - t0), vis: cs.visibility, op: Math.round(parseFloat(cs.opacity) * 1000) / 1000, tr: cs.transform === 'none' ? 'none' : cs.transform, pe: cs.pointerEvents });
      prev = sig;
    }
    if (performance.now() - t0 > 650) break;
  }
  return out;
});

await page.cdp('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
await page.goto(BASE + '&t=' + Date.now(), { timeout: 30000 });
await page.waitForFunction(() => document.readyState === 'complete' && !!document.querySelector('.eui-burger'), undefined, { timeout: 20000 });
await page.waitForTimeout(700);

console.log('ASSETS', JSON.stringify(await page.evaluate(() => ({
  css: document.querySelector('link[href*="unified.css"]').getAttribute('href'),
  js: [...document.scripts].map(s => s.getAttribute('src')).filter(Boolean).filter(s => s.includes('eidolon-site')),
  reducedMotion: matchMedia('(prefers-reduced-motion: reduce)').matches,
}))));
console.log('CSS_RULE_PRESENT', JSON.stringify(await page.evaluate(async () => {
  const href = document.querySelector('link[href*="unified.css"]').href;
  const text = await (await fetch(href)).text();
  return { navTransition: text.includes('transition: opacity .18s ease, transform .24s ease, visibility 0s linear .24s'), stale: text.includes('display: none !important; flex-direction: column; align-items: stretch; gap: .7rem;') };
})));

const initial = await state();
console.log('INITIAL', JSON.stringify(initial));
console.log('SHOT_CLOSED', await page.screenshot({ path: shots + '/verified-closed-390.png' }));

const opening = await sampleToggle();
console.log('OPENING_SAMPLES', JSON.stringify(opening));
const opened = await state();
console.log('OPENED', JSON.stringify(opened));
console.log('SHOT_OPEN', await page.screenshot({ path: shots + '/verified-open-390.png' }));

const closing = await sampleToggle();
console.log('CLOSING_SAMPLES', JSON.stringify(closing));
const closed = await state();
console.log('CLOSED', JSON.stringify(closed));

// Escape closes and returns focus to the burger.
await page.evaluate(() => document.querySelector('.eui-burger').click());
await page.waitForFunction(() => document.querySelector('#primaryNav').classList.contains('show'), undefined, { timeout: 3000 });
await page.waitForTimeout(500);
await page.keyboard.press('Escape');
await page.waitForFunction(() => !document.querySelector('#primaryNav').classList.contains('show'), undefined, { timeout: 3000 });
await page.waitForTimeout(350);
console.log('AFTER_ESCAPE', JSON.stringify(await state()));

// A link tap still closes the menu on mobile; block the navigation for this check only.
await page.evaluate(() => {
  document.querySelector('#primaryNav').addEventListener('click', e => { const a = e.target.closest('a'); if (a) e.preventDefault(); }, { capture: true, once: true });
});
await page.evaluate(() => document.querySelector('.eui-burger').click());
await page.waitForFunction(() => getComputedStyle(document.querySelector('#primaryNav')).opacity === '1', undefined, { timeout: 3000 });
await page.click('#primaryNav a >> nth=0');
await page.waitForTimeout(500);
console.log('AFTER_LINK_TAP', JSON.stringify(await state()));

// Rapid toggling should end in the correct state without getting stuck.
await page.evaluate(() => document.querySelector('.eui-burger').click());
await page.waitForTimeout(90);
await page.evaluate(() => document.querySelector('.eui-burger').click());
await page.waitForTimeout(70);
await page.evaluate(() => document.querySelector('.eui-burger').click());
await page.waitForTimeout(650);
console.log('AFTER_RAPID_TOGGLES', JSON.stringify(await state()));

// Desktop stays unchanged: inline nav visible, burger hidden, no motion transform.
await page.cdp('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
await page.goto(BASE + '&desktop=1', { timeout: 30000 });
await page.waitForFunction(() => document.readyState === 'complete' && !!document.querySelector('.eui-burger'), undefined, { timeout: 20000 });
await page.waitForTimeout(500);
console.log('DESKTOP', JSON.stringify(await page.evaluate(() => {
  const burger = document.querySelector('.eui-burger');
  const nav = document.querySelector('#primaryNav');
  const cs = getComputedStyle(nav);
  return { burgerDisplay: getComputedStyle(burger).display, navDisplay: cs.display, visibility: cs.visibility, opacity: cs.opacity, transform: cs.transform, pointerEvents: cs.pointerEvents, navRect: (() => { const r = nav.getBoundingClientRect(); return [r.x, r.y, r.width, r.height].map(v => Math.round(v)); })(), docWidth: document.documentElement.scrollWidth, innerWidth };
})));
console.log('SHOT_DESKTOP', await page.screenshot({ path: shots + '/verified-desktop-1440.png' }));

// Reduced motion: menu must appear/disappear immediately with no delayed visibility.
await page.cdp('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
await page.cdp('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
await page.goto(BASE + '&reduce=1', { timeout: 30000 });
await page.waitForFunction(() => document.readyState === 'complete' && !!document.querySelector('.eui-burger'), undefined, { timeout: 20000 });
const reduced = await page.evaluate(async () => {
  const burger = document.querySelector('.eui-burger');
  const nav = document.querySelector('#primaryNav');
  const snap = () => { const cs = getComputedStyle(nav); return { reduced: matchMedia('(prefers-reduced-motion: reduce)').matches, vis: cs.visibility, op: cs.opacity, tr: cs.transform, dur: cs.transitionDuration, delay: cs.transitionDelay }; };
  const out = { before: snap() };
  burger.click();
  await new Promise(r => requestAnimationFrame(r));
  await new Promise(r => requestAnimationFrame(r));
  out.opened = snap();
  burger.click();
  await new Promise(r => requestAnimationFrame(r));
  await new Promise(r => requestAnimationFrame(r));
  await new Promise(r => setTimeout(r, 80));
  out.closed = snap();
  return out;
});
console.log('REDUCED_MOTION', JSON.stringify(reduced));

// Restore emulation for future rounds.
await page.cdp('Emulation.setEmulatedMedia', { features: [] });
console.log('DONE');
