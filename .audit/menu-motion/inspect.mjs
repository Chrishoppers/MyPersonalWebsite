const task = await createTaskSpace('chris-hopper-menu-motion');
const page = task.page('p1');
const shots = 'C:/Users/CSH/Desktop/1/.audit/menu-motion';

await page.cdp('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
await page.goto('http://127.0.0.1:5095/?motion=inspect', { timeout: 30000 });
await page.waitForFunction(() => document.readyState === 'complete' && !!document.querySelector('.eui-burger'), undefined, { timeout: 20000 });
await page.waitForTimeout(800);

const before = await page.evaluate(() => {
  const burger = document.querySelector('.eui-burger');
  const nav = document.querySelector('#primaryNav');
  const cs = getComputedStyle(nav);
  return {
    viewport: [innerWidth, innerHeight],
    nav: { display: cs.display, visibility: cs.visibility, opacity: cs.opacity, transform: cs.transform, transition: cs.transition, maxHeight: cs.maxHeight },
    burger: { expanded: burger.getAttribute('aria-expanded'), label: burger.getAttribute('aria-label'), class: burger.className },
    spans: [...burger.children].map(s => { const c = getComputedStyle(s); return { transform: c.transform, opacity: c.opacity, transition: c.transition }; }),
    reducedMotion: matchMedia('(prefers-reduced-motion: reduce)').matches,
  };
});
console.log('BEFORE', JSON.stringify(before));
console.log('SHOT_BEFORE', await page.screenshot({ path: shots + '/before-click.png' }));

const samples = await page.evaluate(async () => {
  const burger = document.querySelector('.eui-burger');
  const nav = document.querySelector('#primaryNav');
  const out = [];
  const t0 = performance.now();
  burger.click();
  for (let i = 0; i < 40; i++) {
    await new Promise(r => requestAnimationFrame(r));
    const cs = getComputedStyle(nav);
    const r = nav.getBoundingClientRect();
    const spans = [...burger.children].map(s => { const c = getComputedStyle(s); return c.transform + '|' + c.opacity; });
    out.push({ t: Math.round(performance.now() - t0), display: cs.display, vis: cs.visibility, op: cs.opacity, tr: cs.transform, h: Math.round(r.height), top: Math.round(r.top), spans });
  }
  return out;
});
console.log('SAMPLES', JSON.stringify(samples));
console.log('SHOT_AFTER', await page.screenshot({ path: shots + '/after-click.png' }));

await page.waitForTimeout(500);
console.log('OPEN_STATE', JSON.stringify(await page.evaluate(() => {
  const nav = document.querySelector('#primaryNav');
  const burger = document.querySelector('.eui-burger');
  const cs = getComputedStyle(nav);
  return { class: nav.className, expanded: burger.getAttribute('aria-expanded'), label: burger.getAttribute('aria-label'), display: cs.display, opacity: cs.opacity, transform: cs.transform, visibility: cs.visibility, rect: (() => { const r = nav.getBoundingClientRect(); return [r.x, r.y, r.width, r.height].map(v => Math.round(v * 100) / 100); })() };
})));

await page.click('.eui-burger');
await page.waitForTimeout(800);
console.log('CLOSED_STATE', JSON.stringify(await page.evaluate(() => {
  const nav = document.querySelector('#primaryNav');
  const burger = document.querySelector('.eui-burger');
  const cs = getComputedStyle(nav);
  return { class: nav.className, expanded: burger.getAttribute('aria-expanded'), label: burger.getAttribute('aria-label'), display: cs.display, opacity: cs.opacity, transform: cs.transform, visibility: cs.visibility };
})));
console.log('DONE');
