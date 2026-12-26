const task = await useTaskSpace('chris-hopper-wild-blue');
const page = task.page('p1');
await page.cdp('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
await page.goto('http://127.0.0.1:5095/?brand=blue-footer', { timeout: 30000 });
await page.waitForFunction(() => document.readyState === 'complete' && document.querySelector('.eui-header .eui-brand__logo').complete, undefined, { timeout: 20000 });
await page.waitForTimeout(2000);
const fontInfo = await page.evaluate(async () => {
  await document.fonts.load('20px ArtierEN', 'Build · Play · Reflect');
  return { status: document.fonts.status, artier: [...document.fonts].filter(f => f.family.includes('Artier')).map(f => ({ family: f.family, status: f.status, weight: f.weight, style: f.style })), check: document.fonts.check('20px ArtierEN') };
});
console.log('FONT', JSON.stringify(fontInfo));
await page.evaluate(() => { document.documentElement.style.scrollBehavior = 'auto'; window.scrollTo(0, document.documentElement.scrollHeight); });
await page.waitForTimeout(1300);
console.log('AT_FOOTER', JSON.stringify(await page.evaluate(() => { const b = el => { const r = el.getBoundingClientRect(); return [r.x, r.y, r.width, r.height].map(v => Math.round(v * 100) / 100); }; const m = document.querySelector('.eui-footer__motto'); return { scrollY, innerHeight, docHeight: document.documentElement.scrollHeight, footer: b(document.querySelector('.eui-footer')), logo: b(document.querySelector('.eui-footer .eui-brand__logo')), motto: b(m), mottoIcon: b(m.querySelector('i')), font: getComputedStyle(m).fontFamily, color: getComputedStyle(m).color }; })));
console.log('SHOT', await page.screenshot({ path: 'C:/Users/CSH/Desktop/1/.brand-artier/verify/footer-1440.png' }));
