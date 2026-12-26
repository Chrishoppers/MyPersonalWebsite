import fs from 'node:fs';

const out = 'C:/Users/CSH/Desktop/1/.audit/nav-polish';
const task = await useTaskSpace('chris-hopper-nav-polish');
const page = task.page('p1');

await page.cdp('Emulation.setEmulatedMedia', { features: [] });
await page.cdp('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
await page.goto('http://127.0.0.1:5095/?nav-motion=details', { timeout: 30000 });
await page.waitForFunction(() => document.readyState === 'complete' && !!document.getElementById('euiHeader'), undefined, { timeout: 15000 });
await page.evaluate(async () => { await document.fonts.ready; window.scrollTo(0, 0); });
await page.waitForTimeout(500);

const readButton = () => page.evaluate(() => {
    const h = document.getElementById('euiHeader'); const inner = h.querySelector('.eui-header__inner'); const btn = document.getElementById('euiBackToTop');
    const b = btn.getBoundingClientRect(); const hit = document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2); const cs = getComputedStyle(btn);
    return { y: Math.round(scrollY), compact: h.classList.contains('is-scrolled'), scrollBehavior: getComputedStyle(document.documentElement).scrollBehavior, hovered: btn.matches(':hover'), background: cs.backgroundColor, color: cs.color, shadow: cs.boxShadow, transform: cs.transform, opacity: cs.opacity, pe: cs.pointerEvents, rect: [b.x, b.y, b.width, b.height].map(n => Math.round(n * 100) / 100), hitInsideButton: !!(hit && btn.contains(hit)), innerOpacity: getComputedStyle(inner).opacity, innerTransform: getComputedStyle(inner).transform, innerInert: inner.inert, innerAria: inner.getAttribute('aria-hidden'), btnAria: btn.getAttribute('aria-hidden'), btnTab: btn.tabIndex, headerPE: getComputedStyle(h).pointerEvents, headerBg: getComputedStyle(h).backgroundColor };
});

await page.evaluate(() => window.scrollTo({ top: 640, left: 0, behavior: 'instant' }));
await page.waitForFunction(() => document.getElementById('euiHeader').classList.contains('is-scrolled'), undefined, { timeout: 5000 });
await page.waitForTimeout(1100);
console.log('SETTLED_COMPACT', JSON.stringify(await readButton()));

// Hover state, sampled over time, then leave.
await page.hover('#euiBackToTop');
for (const ms of [40, 120, 250, 450]) {
    await page.waitForTimeout(ms);
    console.log('HOVER_' + ms, JSON.stringify(await readButton()));
}
console.log('SHOT_HOVER', await page.screenshot({ path: out + '/after-compact-hover-1440.png' }));
await page.cdp('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 20, y: 300, button: 'none' });
await page.waitForTimeout(400);
console.log('LEFT', JSON.stringify(await readButton()));

// Real pointer click returns to top; verify expanded state fully settles.
await page.click('#euiBackToTop');
await page.waitForFunction(() => window.scrollY <= 1, undefined, { timeout: 6000 });
await page.waitForFunction(() => { const h = document.getElementById('euiHeader'); const i = h.querySelector('.eui-header__inner'); return !h.classList.contains('is-scrolled') && !i.inert && getComputedStyle(i).opacity === '1' && getComputedStyle(document.getElementById('euiBackToTop')).opacity === '0'; }, undefined, { timeout: 5000 });
await page.waitForTimeout(900);
console.log('SETTLED_TOP', JSON.stringify(await readButton()));
console.log('TOP_ACTIVE', JSON.stringify(await page.evaluate(() => ({ tag: document.activeElement.tagName, cls: document.activeElement.className, text: document.activeElement.textContent.trim().slice(0, 30) }))));

// Reload while mid-page: after restoration, the header should still match the scroll position.
await page.evaluate(() => window.scrollTo({ top: 640, left: 0, behavior: 'instant' }));
await page.waitForFunction(() => document.getElementById('euiHeader').classList.contains('is-scrolled'), undefined, { timeout: 5000 });
await page.waitForTimeout(900);
await page.reload({ waitUntil: 'load', timeout: 30000 }).catch(async () => { await page.waitForFunction(() => document.readyState === 'complete', undefined, { timeout: 15000 }); });
await page.waitForFunction(() => document.readyState === 'complete' && !!document.getElementById('euiHeader'), undefined, { timeout: 15000 });
await page.waitForTimeout(1200);
console.log('AFTER_RELOAD', JSON.stringify(await readButton()));

// Bring it back top via wheel-like scroll (not button), then check the header breathes back.
await page.evaluate(() => window.scrollTo({ top: 0, left: 0, behavior: 'instant' }));
await page.waitForFunction(() => !document.getElementById('euiHeader').classList.contains('is-scrolled'), undefined, { timeout: 4000 });
await page.waitForTimeout(900);
console.log('BACK_TOP_BY_SCROLL', JSON.stringify(await readButton()));

// Notifications close when the header compacts (keyboard focus is not left in an inert subtree).
await page.click('.eui-burger');
await page.waitForFunction(() => document.querySelector('#primaryNav').classList.contains('show'), undefined, { timeout: 5000 });
await page.waitForTimeout(600);
await page.click('#notifToggle');
await page.waitForFunction(() => getComputedStyle(document.getElementById('notifDropdown')).display !== 'none', undefined, { timeout: 5000 });
console.log('NOTIF_OPEN_BEFORE_SCROLL', JSON.stringify(await page.evaluate(() => ({ ddShow: document.getElementById('notifDropdown').classList.contains('show'), navShow: document.getElementById('primaryNav').classList.contains('show'), activeId: document.activeElement.id }))));
await page.evaluate(() => window.scrollTo({ top: 500, left: 0, behavior: 'instant' }));
await page.waitForFunction(() => document.getElementById('euiHeader').classList.contains('is-scrolled'), undefined, { timeout: 5000 });
await page.waitForTimeout(700);
console.log('NOTIF_AFTER_SCROLL', JSON.stringify(await page.evaluate(() => { const inner = document.querySelector('.eui-header__inner'); return { ddShow: document.getElementById('notifDropdown').classList.contains('show'), ddDisplay: getComputedStyle(document.getElementById('notifDropdown')).display, navShow: document.getElementById('primaryNav').classList.contains('show'), burgerExpanded: document.querySelector('.eui-burger').getAttribute('aria-expanded'), activeId: document.activeElement.id || document.activeElement.tagName, activeInsideInner: inner.contains(document.activeElement), innerInert: inner.inert }; })));

console.log('DONE');
