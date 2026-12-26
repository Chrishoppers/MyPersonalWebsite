import fs from 'node:fs';

const shots = 'C:/Users/CSH/Desktop/1/.audit/nav-polish';
fs.mkdirSync(shots, { recursive: true });

const task = await useTaskSpace('chris-hopper-nav-polish');
const page = task.page('p1');

await page.cdp('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
await page.cdp('Emulation.setEmulatedMedia', { features: [] });
await page.goto('http://127.0.0.1:5095/?nav-motion=desktop', { timeout: 30000 });
await page.waitForFunction(() => document.readyState === 'complete', undefined, { timeout: 15000 });
await page.evaluate(async () => { await document.fonts.ready; window.scrollTo({ top: 0, left: 0, behavior: 'instant' }); });
await page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));

const snapshot = () => page.evaluate(() => {
    const h = document.getElementById('euiHeader');
    const inner = h ? h.querySelector('.eui-header__inner') : null;
    const btn = document.getElementById('euiBackToTop');
    const round = (n) => Math.round(n * 100) / 100;
    const rect = (el) => { const r = el.getBoundingClientRect(); return [r.x, r.y, r.width, r.height].map(round); };
    const hcs = h ? getComputedStyle(h) : null;
    const ics = inner ? getComputedStyle(inner) : null;
    const bcs = btn ? getComputedStyle(btn) : null;
    const hit = btn ? document.elementFromPoint(btn.getBoundingClientRect().x + btn.getBoundingClientRect().width / 2, btn.getBoundingClientRect().y + btn.getBoundingClientRect().height / 2) : null;
    const topLeft = document.elementFromPoint(90, 36);
    const a = document.activeElement;
    return {
        scrollY: round(window.scrollY), viewport: [innerWidth, innerHeight], docW: document.documentElement.scrollWidth,
        cls: h ? h.className : null, header: h ? rect(h) : null, headerBg: hcs && hcs.backgroundColor, headerPE: hcs && hcs.pointerEvents, headerBackdrop: hcs && hcs.backdropFilter,
        inner: inner ? { rect: rect(inner), opacity: ics.opacity, transform: ics.transform, pointerEvents: ics.pointerEvents, inert: inner.inert, ariaHidden: inner.getAttribute('aria-hidden') } : null,
        btn: btn ? { rect: rect(btn), opacity: bcs.opacity, transform: bcs.transform, pointerEvents: bcs.pointerEvents, visibility: bcs.visibility, tabIndex: btn.tabIndex, ariaHidden: btn.getAttribute('aria-hidden'), label: btn.getAttribute('aria-label'), radius: bcs.borderRadius, color: bcs.color, background: bcs.backgroundColor, hitSelf: !!hit && (hit === btn || btn.contains(hit)), hitTag: hit ? (hit.tagName + '.' + hit.className.baseVal?.replace(/^$/, '') || hit.tagName) : null } : null,
        topLeftHit: topLeft ? { tag: topLeft.tagName, id: topLeft.id, cls: typeof topLeft.className === 'string' ? topLeft.className : '', insideHeader: !!(h && h.contains(topLeft)), insideInner: !!(inner && inner.contains(topLeft)) } : null,
        active: a ? { tag: a.tagName, id: a.id, cls: typeof a.className === 'string' ? a.className : '' } : null,
        headerTransition: hcs && hcs.transitionDuration, innerTransition: ics && ics.transitionDuration, btnTransition: bcs && bcs.transitionDuration,
    };
});

console.log('TOP', JSON.stringify(await snapshot()));
console.log('SHOT_TOP', await page.screenshot({ path: shots + '/after-top-1440.png' }));

// Scroll down and record real computed styles frame by frame.
const downFrames = await page.evaluate(() => new Promise(resolve => {
    const h = document.getElementById('euiHeader');
    const inner = h.querySelector('.eui-header__inner');
    const btn = document.getElementById('euiBackToTop');
    const round = (n) => Math.round(n * 1000) / 1000;
    const sample = (t) => {
        const ics = getComputedStyle(inner); const bcs = getComputedStyle(btn); const hcs = getComputedStyle(h);
        return { t: Math.round(t), y: Math.round(window.scrollY), on: h.classList.contains('is-scrolled'), inOp: round(+ics.opacity), inT: ics.transform, btOp: round(+bcs.opacity), btT: bcs.transform, bg: hcs.backgroundColor, pe: hcs.pointerEvents, inert: inner.inert, tab: btn.tabIndex, btnAria: btn.getAttribute('aria-hidden') };
    };
    const out = [];
    const t0 = performance.now();
    const before = sample(0); before.before = true; out.push(before);
    window.scrollTo({ top: 700, left: 0, behavior: 'instant' });
    function tick(now) {
        out.push(sample(now - t0));
        if (now - t0 < 1100) requestAnimationFrame(tick); else resolve(out);
    }
    requestAnimationFrame(tick);
}));
const downReport = downFrames.filter((f, i) => i === 0 || i === downFrames.length - 1 || i % Math.max(1, Math.round(downFrames.length / 12)) === 0 || f.t < 240);
console.log('DOWN_FRAMES', JSON.stringify(downReport));
console.log('DOWN_SUMMARY', JSON.stringify({ frames: downFrames.length, intermediateInnerOpacity: downFrames.filter(f => f.on && f.inOp > 0 && f.inOp < 1).length, intermediateButtonOpacity: downFrames.filter(f => f.on && f.btOp > 0 && f.btOp < 1).length, intermediateInnerTransform: downFrames.filter(f => f.on && f.inT !== 'none' && f.inT !== 'matrix(1, 0, 0, 1, 0, 0)').length, firstOn: downFrames.find(f => f.on), last: downFrames[downFrames.length - 1] }));
await page.waitForFunction(() => {
    const inner = document.querySelector('.eui-header__inner'); const btn = document.getElementById('euiBackToTop');
    return getComputedStyle(inner).opacity === '0' && getComputedStyle(btn).opacity === '1';
}, undefined, { timeout: 5000 });
// Headless frame pacing is very sparse; let every transition settle before judging final geometry.
await page.evaluate(() => new Promise(r => setTimeout(r, 700)));
console.log('COMPACT', JSON.stringify(await snapshot()));
console.log('SHOT_COMPACT', await page.screenshot({ path: shots + '/after-compact-1440.png' }));

// Hover state (no need to keep it), then click to return to the top.
await page.hover('#euiBackToTop');
await page.evaluate(() => new Promise(r => setTimeout(r, 450)));
console.log('HOVER', JSON.stringify(await page.evaluate(() => { const b = document.getElementById('euiBackToTop'); const c = getComputedStyle(b); const r = b.getBoundingClientRect(); return { background: c.backgroundColor, color: c.color, ring: c.boxShadow, center: [r.x + r.width / 2, r.y + r.height / 2] }; })));

await page.click('#euiBackToTop');
// Capture the return-to-top journey: keep scrolling while sampling, then the header should expand.
const upFrames = await page.evaluate(() => new Promise(resolve => {
    const h = document.getElementById('euiHeader');
    const inner = h.querySelector('.eui-header__inner');
    const btn = document.getElementById('euiBackToTop');
    const round = (n) => Math.round(n * 1000) / 1000;
    const sample = (t) => {
        const ics = getComputedStyle(inner); const bcs = getComputedStyle(btn);
        return { t: Math.round(t), y: Math.round(window.scrollY), on: h.classList.contains('is-scrolled'), inOp: round(+ics.opacity), inT: ics.transform, btOp: round(+bcs.opacity), btT: bcs.transform, pe: h.className.includes('is-scrolled') ? getComputedStyle(h).pointerEvents : 'auto', inert: inner.inert };
    };
    const out = []; const t0 = performance.now();
    function tick(now) { out.push(sample(now - t0)); if (now - t0 < 1900) requestAnimationFrame(tick); else resolve(out); }
    requestAnimationFrame(tick);
}));
const upReport = upFrames.filter((f, i) => i === 0 || i === upFrames.length - 1 || i % Math.max(1, Math.round(upFrames.length / 14)) === 0);
console.log('UP_FRAMES', JSON.stringify(upReport));
console.log('UP_SUMMARY', JSON.stringify({ frames: upFrames.length, intermediateScroll: upFrames.filter(f => f.on && f.y > 0 && f.y < 700).length, intermediateInnerOpacity: upFrames.filter(f => !f.on && f.inOp > 0 && f.inOp < 1).length, intermediateButtonOpacity: upFrames.filter(f => !f.on && f.btOp > 0 && f.btOp < 1).length, intermediateInnerTransform: upFrames.filter(f => !f.on && f.inT !== 'none' && f.inT !== 'matrix(1, 0, 0, 1, 0, 0)').length, firstTop: upFrames.find(f => !f.on), last: upFrames[upFrames.length - 1] }));

await page.waitForFunction(() => window.scrollY <= 1, undefined, { timeout: 4000 });
await page.waitForFunction(() => { const inner = document.querySelector('.eui-header__inner'); const btn = document.getElementById('euiBackToTop'); return getComputedStyle(inner).opacity === '1' && getComputedStyle(btn).opacity === '0' && !inner.inert; }, undefined, { timeout: 4000 });
await page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
console.log('RETURNED', JSON.stringify(await snapshot()));
console.log('SHOT_RETURNED', await page.screenshot({ path: shots + '/after-returned-1440.png' }));

// Threshold: only a real scroll away from the very top should collapse the header.
const threshold = {};
for (const y of [0, 2, 4, 5, 12]) {
    await page.evaluate((top) => window.scrollTo({ top, left: 0, behavior: 'instant' }), y);
    await page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
    threshold[y] = await page.evaluate(() => ({ y: Math.round(scrollY), compact: document.getElementById('euiHeader').classList.contains('is-scrolled') }));
}
console.log('THRESHOLD', JSON.stringify(threshold));
await page.evaluate(() => window.scrollTo({ top: 0, left: 0, behavior: 'instant' }));
await page.waitForFunction(() => !document.getElementById('euiHeader').classList.contains('is-scrolled'), undefined, { timeout: 2000 });
await page.waitForFunction(() => getComputedStyle(document.querySelector('.eui-header__inner')).opacity === '1', undefined, { timeout: 2000 });

// Keyboard path: after scrolling, the round button is focusable and Enter returns to the top.
await page.evaluate(() => window.scrollTo({ top: 520, left: 0, behavior: 'instant' }));
await page.waitForFunction(() => document.getElementById('euiHeader').classList.contains('is-scrolled'), undefined, { timeout: 2000 });
await page.focus('#euiBackToTop');
const focusState = await page.evaluate(() => ({ activeId: document.activeElement.id, outline: getComputedStyle(document.activeElement).outlineStyle, tabIndex: document.activeElement.tabIndex, ariaHidden: document.activeElement.getAttribute('aria-hidden') }));
console.log('KEYBOARD_FOCUS', JSON.stringify(focusState));
await page.keyboard.press('Enter');
await page.waitForFunction(() => window.scrollY <= 1, undefined, { timeout: 4000 });
await page.waitForFunction(() => { const inner = document.querySelector('.eui-header__inner'); return !document.getElementById('euiHeader').classList.contains('is-scrolled') && !inner.inert && getComputedStyle(inner).opacity === '1'; }, undefined, { timeout: 4000 });
console.log('KEYBOARD_RETURN_ACTIVE', JSON.stringify(await page.evaluate(() => ({ y: Math.round(scrollY), activeTag: document.activeElement.tagName, activeCls: document.activeElement.className, activeInsideHeader: document.getElementById('euiHeader').contains(document.activeElement) }))));

// Reduced motion: transition durations collapse; return-to-top should be immediate.
await page.cdp('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
await page.evaluate(() => window.scrollTo({ top: 0, left: 0, behavior: 'instant' }));
await page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
await page.evaluate(() => window.scrollTo({ top: 600, left: 0, behavior: 'instant' }));
await page.waitForFunction(() => document.getElementById('euiHeader').classList.contains('is-scrolled'), undefined, { timeout: 1000 });
await page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
console.log('REDUCED_STATE', JSON.stringify(await page.evaluate(() => { const h = document.getElementById('euiHeader'); const inner = h.querySelector('.eui-header__inner'); const btn = document.getElementById('euiBackToTop'); return { reduce: matchMedia('(prefers-reduced-motion: reduce)').matches, innerOpacity: getComputedStyle(inner).opacity, innerDuration: getComputedStyle(inner).transitionDuration, btnOpacity: getComputedStyle(btn).opacity, btnDuration: getComputedStyle(btn).transitionDuration, scrollY: Math.round(scrollY) }; })));
await page.click('#euiBackToTop');
await page.waitForFunction(() => window.scrollY <= 1, undefined, { timeout: 1000 });
await page.waitForFunction(() => !document.getElementById('euiHeader').classList.contains('is-scrolled'), undefined, { timeout: 2000 });
console.log('REDUCED_RETURN', JSON.stringify(await page.evaluate(() => ({ y: Math.round(scrollY), compact: document.getElementById('euiHeader').classList.contains('is-scrolled') }))));
await page.cdp('Emulation.setEmulatedMedia', { features: [] });

console.log('DONE');
