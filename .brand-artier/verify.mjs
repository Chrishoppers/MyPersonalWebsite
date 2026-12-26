import fs from 'node:fs';
const shots = 'C:/Users/CSH/Desktop/1/.brand-artier/verify';
fs.mkdirSync(shots, { recursive: true });
const task = await createTaskSpace('chris-hopper-wild-blue');
const page = task.page('p1');

const measure = () => {
  const box = el => { if (!el) return null; const r = el.getBoundingClientRect(); return [r.x, r.y, r.width, r.height].map(v => Math.round(v * 100) / 100); };
  const logo = document.querySelector('.eui-header .eui-brand__logo');
  const mark = document.querySelector('.eui-header .eui-brand__mark');
  const burger = document.querySelector('.eui-burger');
  const nav = document.querySelector('.eui-nav');
  const action = document.querySelector('.eui-nav-actions');
  const motto = document.querySelector('.eui-footer__motto');
  const active = logo || mark;
  const cs = active ? getComputedStyle(active) : null;
  return {
    viewport: [innerWidth, innerHeight], docWidth: document.documentElement.scrollWidth, title: document.title, ready: document.readyState,
    brand: active ? { cls: active.className, src: active.getAttribute('src'), currentSrc: active.currentSrc, complete: active.complete, natural: [active.naturalWidth, active.naturalHeight], rect: box(active), style: { height: cs.height, width: cs.width, display: cs.display }, alt: active.alt } : null,
    brandLink: box(document.querySelector('.eui-header .eui-brand')), header: box(document.querySelector('.eui-header')), burger: box(burger), nav: box(nav), actions: box(action), motto: motto ? { text: motto.textContent.trim(), rect: box(motto), style: { fontFamily: getComputedStyle(motto).fontFamily, fontSize: getComputedStyle(motto).fontSize, color: getComputedStyle(motto).color } } : null,
    footerLogo: box(document.querySelector('.eui-footer .eui-brand__logo')),
    favicons: [...document.querySelectorAll('link[rel*=icon]')].map(l => l.rel + ' ' + l.getAttribute('href')).slice(0, 8),
    fontFaces: [...document.fonts].map(f => `${f.family}:${f.status}:${f.weight}`), artierReady: document.fonts.check('20px ArtierEN')
  };
};

await page.cdp('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
await page.goto('http://127.0.0.1:5095/?brand=blue-proof', { timeout: 30000 });
await page.waitForFunction(() => { const i = document.querySelector('.eui-header .eui-brand__logo'); return document.readyState === 'complete' && i && i.complete && i.naturalWidth > 100; }, undefined, { timeout: 25000 });
await page.waitForTimeout(2400);
console.log('DESKTOP', JSON.stringify(await page.evaluate(measure)));
console.log('SHOT_DESKTOP', await page.screenshot({ path: shots + '/desktop-1440.png' }));

await page.evaluate(() => document.querySelector('.eui-footer__brand').scrollIntoView({ block: 'center' }));
await page.waitForTimeout(600);
console.log('FOOTER_DETAIL', JSON.stringify(await page.evaluate(() => {
  const b = el => { const r = el.getBoundingClientRect(); return [r.x, r.y, r.width, r.height].map(v => Math.round(v * 100) / 100); };
  const m = document.querySelector('.eui-footer__motto');
  return { scrollY, motto: b(m), mottoText: m.textContent.trim(), mottoIcon: b(m.querySelector('i')), mottoStyles: { font: getComputedStyle(m).fontFamily, size: getComputedStyle(m).fontSize, spacing: getComputedStyle(m).letterSpacing, transform: getComputedStyle(m).textTransform, color: getComputedStyle(m).color }, font: [...document.fonts].map(f => `${f.family}:${f.status}`) };
})));
console.log('SHOT_FOOTER', await page.screenshot({ path: shots + '/footer-1440.png' }));

await page.cdp('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
await page.goto('http://127.0.0.1:5095/?brand=blue-mobile', { timeout: 30000 });
await page.waitForFunction(() => { const i = document.querySelector('.eui-header .eui-brand__logo'); return document.readyState === 'complete' && i && i.complete && i.naturalWidth > 100; }, undefined, { timeout: 20000 });
await page.waitForTimeout(2200);
const mobile = await page.evaluate(measure);
console.log('MOBILE', JSON.stringify(mobile));
console.log('MOBILE_GAP', Math.round((mobile.burger[0] - mobile.brandLink[0] - mobile.brandLink[2]) * 100) / 100);
console.log('SHOT_MOBILE', await page.screenshot({ path: shots + '/mobile-390.png' }));
await page.click('.eui-burger');
await page.waitForFunction(() => document.querySelector('#primaryNav').classList.contains('show'), undefined, { timeout: 5000 });
await page.waitForTimeout(400);
console.log('MENU', JSON.stringify(await page.evaluate(() => ({ expanded: document.querySelector('.eui-burger').getAttribute('aria-expanded'), navShow: document.querySelector('#primaryNav').className, navRect: (() => { const r = document.querySelector('#primaryNav').getBoundingClientRect(); return [r.x, r.y, r.width, r.height]; })() }))));
console.log('SHOT_MENU', await page.screenshot({ path: shots + '/menu-390.png' }));

await page.goto('http://127.0.0.1:5095/?brand=blue-restricted', { timeout: 30000 });
await page.waitForFunction(() => { const i = document.querySelector('.eui-header .eui-brand__logo'); return document.readyState === 'complete' && i && i.complete && i.naturalWidth > 100; }, undefined, { timeout: 20000 });
await page.waitForTimeout(1800);
await page.evaluate(() => {
  const brand = document.querySelector('.eui-header .eui-brand');
  brand.innerHTML = '<img class="eui-brand__mark" src="/images/brand/chris-hopper-mark-on-dark.svg" alt="" width="1313" height="906"><span class="eui-brand__fallback">资源专区</span>';
});
await page.waitForFunction(() => { const i = document.querySelector('.eui-header .eui-brand__mark'); return i && i.complete && i.naturalWidth > 100; }, undefined, { timeout: 10000 });
const restricted = await page.evaluate(measure);
console.log('RESTRICTED', JSON.stringify(restricted));
console.log('RESTRICTED_GAP', Math.round((restricted.burger[0] - restricted.brandLink[0] - restricted.brandLink[2]) * 100) / 100);
await page.waitForTimeout(800);
console.log('SHOT_RESTRICTED', await page.screenshot({ path: shots + '/restricted-390.png' }));
console.log('DONE');
