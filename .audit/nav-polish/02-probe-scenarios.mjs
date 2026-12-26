import fs from 'node:fs';
const out = 'C:/Users/CSH/Desktop/1/.audit/nav-polish';
fs.mkdirSync(out, { recursive: true });
const task = await useTaskSpace('chris-hopper-nav-polish');
const page = task.page('p1');

const probe = () => {
  const rr = e => { if (!e) return null; const b = e.getBoundingClientRect(); return [b.x, b.y, b.width, b.height].map(n => Math.round(n * 100) / 100); };
  const dd = document.querySelector('#notifDropdown');
  const nav = document.querySelector('#primaryNav');
  const head = document.querySelector('#euiHeader');
  const s = dd ? getComputedStyle(dd) : null;
  const b = dd ? dd.getBoundingClientRect() : null;
  const pts = b ? [[Math.max(1, b.x + b.width / 2), Math.max(1, b.y + 30)], [Math.max(1, b.x + b.width / 2), Math.max(1, Math.min(innerHeight - 2, b.y + b.height / 2))], [Math.max(1, b.x + b.width / 2), Math.max(1, Math.min(innerHeight - 2, b.y + b.height - 15))]] : [];
  return {
    vw: innerWidth, vh: innerHeight, scrollY: Math.round(scrollY), docH: document.documentElement.scrollHeight,
    header: rr(head), headerCls: head && head.className, nav: rr(nav), navCls: nav && nav.className, navTransform: nav ? getComputedStyle(nav).transform : null, navOverflow: nav ? getComputedStyle(nav).overflowY : null,
    dd: dd ? { cls: dd.className, rect: rr(dd), display: s.display, position: s.position, top: s.top, left: s.left, right: s.right, width: s.width, maxHeight: s.maxHeight, zIndex: s.zIndex, opacity: s.opacity, visibility: s.visibility, transform: s.transform } : null,
    bell: rr(document.querySelector('#notifToggle')),
    hits: pts.map(p => { const el = document.elementFromPoint(p[0], p[1]); return { pt: p.map(Math.round), tag: el && el.tagName, id: el && el.id, cls: el && String(el.className).slice(0, 50), inDropdown: !!(el && el.closest('#notifDropdown')) }; }),
    linkRect: rr(document.querySelector('#notifDropdown .notif-footer a')),
    mainTop: rr(document.querySelector('#mainContent')),
    visibleText: (document.querySelector('#mainContent')?.innerText || '').slice(0, 80)
  };
};

async function openAt(width, height, label, scrollBefore = 0) {
  await page.cdp('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: width < 900 });
  await page.goto('http://127.0.0.1:5095/?probe=' + label, { timeout: 30000 });
  await page.waitForFunction(() => document.readyState === 'complete' && !!document.querySelector('#euiHeader'), undefined, { timeout: 15000 });
  await page.waitForTimeout(600);
  if (scrollBefore) {
    await page.evaluate(y => window.scrollTo(0, y), scrollBefore);
    await page.waitForTimeout(350);
  }
  console.log('TOP', label, JSON.stringify(await page.evaluate(probe)));
  await page.click('.eui-burger');
  await page.waitForFunction(() => document.querySelector('#primaryNav').classList.contains('show'), undefined, { timeout: 5000 });
  await page.waitForTimeout(900);
  if (scrollBefore) await page.evaluate(y => window.scrollTo(0, y), scrollBefore);
  await page.waitForTimeout(200);
  console.log('MENU', label, JSON.stringify(await page.evaluate(probe)));
  await page.waitForTimeout(600);
  await page.click('#notifToggle');
  await page.waitForTimeout(700);
  console.log('NOTIF', label, JSON.stringify(await page.evaluate(probe)));
  console.log('SHOT', await page.screenshot({ path: out + '/probe-' + label + '.png' }));
}

await openAt(390, 844, '390-scrolled', 500);
await openAt(576, 800, '576');
await openAt(600, 800, '600');
await openAt(768, 900, '768');
await openAt(844, 390, '844-landscape');
await openAt(320, 568, '320');

// Notifications page after arriving from the mobile menu/dropdown.
await page.cdp('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
await page.goto('http://127.0.0.1:5095/Home/Notifications', { timeout: 30000 });
await page.waitForFunction(() => document.readyState === 'complete', undefined, { timeout: 15000 });
await page.waitForTimeout(1200);
console.log('NOTIF_PAGE', JSON.stringify(await page.evaluate(() => {
  const m = document.querySelector('#mainContent');
  const r = m.getBoundingClientRect();
  return { url: location.href, title: document.title, mainRect: [r.x, r.y, r.width, r.height], mainText: m.innerText.slice(0, 500), scrollY, scrollH: document.documentElement.scrollHeight, html: m.innerHTML.length, bodyOverflow: getComputedStyle(document.body).overflow, bodyHeight: document.body.getBoundingClientRect().height };
})));
console.log('SHOT', await page.screenshot({ path: out + '/probe-notifications-page-390.png' }));
console.log('DONE');
