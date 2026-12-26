import fs from 'node:fs';
const out = 'C:/Users/CSH/Desktop/1/.audit/nav-polish';
fs.mkdirSync(out, { recursive: true });

const task = await createTaskSpace('chris-hopper-nav-polish');
const page = task.page('p1');
await page.cdp('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });

await page.goto('http://127.0.0.1:5095/Auth/Login?demo=admin', { timeout: 30000 });
await page.waitForFunction(() => !location.pathname.toLowerCase().includes('/auth/login') || document.querySelector('#loginForm'), undefined, { timeout: 15000 });
console.log('AFTER_LOGIN_URL', await page.url());
console.log('AFTER_LOGIN_TITLE', await page.title());
console.log('LOGIN_FORM_PRESENT', await page.evaluate(() => !!document.querySelector('#loginForm')));
console.log('BODY_START', (await page.evaluate(() => document.body.innerText)).slice(0, 500));

// If the demo auto-fill did not submit (or credentials differ), print state without touching anything else.
const loggedIn = await page.evaluate(() => !!document.querySelector('#notifToggle'));
if (!loggedIn) {
  console.log('NOT_LOGGED_IN');
  console.log('HINT', await page.evaluate(() => document.querySelector('.eui-demo-box')?.innerText || 'no demo box'));
  process.exitCode = 0;
} else {
  await page.goto('http://127.0.0.1:5095/?navprobe=1', { timeout: 30000 });
  await page.waitForFunction(() => document.readyState === 'complete' && !!document.querySelector('#euiHeader'), undefined, { timeout: 15000 });
  await page.waitForTimeout(1500);
  console.log('HOME_URL', await page.url());
  console.log('HEADER', JSON.stringify(await page.evaluate(() => {
    const r = document.querySelector('#euiHeader').getBoundingClientRect();
    const inner = document.querySelector('.eui-header__inner').getBoundingClientRect();
    return { rect: [r.x, r.y, r.width, r.height], inner: [inner.x, inner.y, inner.width, inner.height], cls: document.querySelector('#euiHeader').className, scrollY, docW: document.documentElement.scrollWidth, vw: innerWidth, vh: innerHeight, user: window.EUI && window.EUI.userId };
  })));
  console.log('SHOT_TOP', await page.screenshot({ path: out + '/existing-top-390.png' }));

  await page.click('.eui-burger');
  await page.waitForFunction(() => document.querySelector('#primaryNav').classList.contains('show'), undefined, { timeout: 5000 });
  await page.waitForTimeout(650);
  console.log('BURGER', JSON.stringify(await page.evaluate(() => {
    const r = e => { const b = e.getBoundingClientRect(); return [b.x, b.y, b.width, b.height].map(n => Math.round(n * 100) / 100); };
    const nav = document.querySelector('#primaryNav');
    const bell = document.querySelector('#notifToggle');
    return { expanded: document.querySelector('.eui-burger').getAttribute('aria-expanded'), nav: r(nav), navCSS: { opacity: getComputedStyle(nav).opacity, transform: getComputedStyle(nav).transform, overflowY: getComputedStyle(nav).overflowY, position: getComputedStyle(nav).position, zIndex: getComputedStyle(nav).zIndex, scrollHeight: nav.scrollHeight, clientHeight: nav.clientHeight }, bell: bell ? r(bell) : null, bellVisible: bell ? !!(bell.offsetWidth || bell.offsetHeight) : null };
  })));
  console.log('SHOT_MENU', await page.screenshot({ path: out + '/existing-menu-390.png' }));

  await page.click('#notifToggle');
  await page.waitForTimeout(450);
  console.log('NOTIF_STATE', JSON.stringify(await page.evaluate(() => {
    const dd = document.querySelector('#notifDropdown');
    const nav = document.querySelector('#primaryNav');
    const head = document.querySelector('#euiHeader');
    const r = e => { const b = e.getBoundingClientRect(); return [b.x, b.y, b.width, b.height].map(n => Math.round(n * 100) / 100); };
    const s = getComputedStyle(dd);
    const chain = [];
    for (let el = dd; el && el !== document.documentElement; el = el.parentElement) {
      const cs = getComputedStyle(el);
      if (cs.transform !== 'none' || cs.filter !== 'none' || cs.backdropFilter !== 'none' || cs.overflowY !== 'visible' || cs.opacity !== '1' || cs.contain !== 'none' || cs.willChange !== 'auto' || cs.perspective !== 'none') {
        chain.push({ tag: el.tagName, id: el.id, cls: String(el.className).slice(0, 70), transform: cs.transform, filter: cs.filter, backdropFilter: cs.backdropFilter, overflowY: cs.overflowY, opacity: cs.opacity, contain: cs.contain, willChange: cs.willChange });
      }
    }
    const b = dd.getBoundingClientRect();
    const pts = [[b.x + b.width / 2, b.y + 60], [b.x + b.width / 2, b.y + b.height / 2], [b.x + b.width / 2, Math.min(innerHeight - 20, b.y + b.height - 20)]];
    return {
      classes: dd.className, expanded: document.querySelector('#notifToggle').getAttribute('aria-expanded'),
      display: s.display, position: s.position, top: s.top, left: s.left, right: s.right, zIndex: s.zIndex, opacity: s.opacity, visibility: s.visibility, pointerEvents: s.pointerEvents,
      rect: r(dd), viewport: [innerWidth, innerHeight], header: r(head), nav: r(nav), headerPos: getComputedStyle(head).position, headerBackdrop: getComputedStyle(head).backdropFilter, headerTransform: getComputedStyle(head).transform,
      chain,
      hitAtPoints: pts.map(p => { const el = document.elementFromPoint(p[0], p[1]); return { pt: p.map(Math.round), tag: el && el.tagName, id: el && el.id, cls: el && String(el.className).slice(0, 60), inDropdown: !!(el && el.closest('#notifDropdown')), inNav: !!(el && el.closest('#primaryNav')) }; }),
      list: dd.querySelector('.notif-list') ? { rect: r(dd.querySelector('.notif-list')), scrollHeight: dd.querySelector('.notif-list').scrollHeight, clientHeight: dd.querySelector('.notif-list').clientHeight } : null
    };
  })));
  console.log('SHOT_NOTIF', await page.screenshot({ path: out + '/existing-notif-open-390.png' }));
  console.log('DONE');
}
