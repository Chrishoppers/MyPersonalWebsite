import fs from 'node:fs';

const out = 'C:/Users/CSH/Desktop/1/.audit/nav-polish';
fs.mkdirSync(out, { recursive: true });
const report = { login: null, widths: {}, extra: {} };

const task = await useTaskSpace('chris-hopper-nav-polish');
const page = task.page('p1');

await page.cdp('Emulation.setEmulatedMedia', { features: [] });
await page.cdp('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });

// The preview server was rebuilt/restarted, so the earlier admin cookie may no longer be valid. Log in again.
await page.goto('http://127.0.0.1:5095/Auth/Login?demo=admin', { timeout: 30000 });
await page.waitForFunction(() => !location.pathname.toLowerCase().includes('/auth/login') || !!document.querySelector('#loginForm'), undefined, { timeout: 15000 });
await page.waitForTimeout(600);
report.login = { url: page.url(), hasNotificationToggle: await page.evaluate(() => !!document.querySelector('#notifToggle')), userId: await page.evaluate(() => (window.EUI && window.EUI.userId) || null) };
console.log('LOGIN', JSON.stringify(report.login));
if (!report.login.hasNotificationToggle) {
    console.log('LOGIN FAILED — form present:', await page.evaluate(() => !!document.querySelector('#loginForm')));
    fs.writeFileSync(out + '/04-report.json', JSON.stringify(report, null, 2));
    process.exit(1);
}

const snap = () => page.evaluate(() => {
    const rr = e => { if (!e) return null; const b = e.getBoundingClientRect(); return [b.x, b.y, b.width, b.height].map(n => Math.round(n * 100) / 100); };
    const desc = e => e ? { tag: e.tagName, id: e.id, cls: typeof e.className === 'string' ? e.className.slice(0, 60) : '', insideBtn: e.closest && e.closest('#euiBackToTop') === e, insideDropdown: !!(e.closest && e.closest('#notifDropdown')), insideHeader: !!(e.closest && e.closest('#euiHeader')) } : null;
    const h = document.getElementById('euiHeader');
    const inner = h.querySelector('.eui-header__inner');
    const btn = document.getElementById('euiBackToTop');
    const nav = document.getElementById('primaryNav');
    const dd = document.getElementById('notifDropdown');
    const bell = document.getElementById('notifToggle');
    const burger = document.querySelector('.eui-burger');
    const cs = el => el ? getComputedStyle(el) : null;
    const b = btn.getBoundingClientRect();
    const nr = nav.getBoundingClientRect();
    const dr = dd ? dd.getBoundingClientRect() : null;
    let ddHits = null;
    if (dd && cs(dd).display !== 'none' && dr.width > 0) {
        ddHits = [0.25, 0.5, 0.78].map(frac => {
            const x = Math.min(innerWidth - 4, Math.max(4, dr.x + dr.width / 2)); const y = Math.min(innerHeight - 4, Math.max(4, dr.y + dr.height * frac));
            const el = document.elementFromPoint(x, y);
            return { pt: [Math.round(x), Math.round(y)], hit: desc(el) };
        });
    }
    return {
        url: location.href.split('?')[0], vw: innerWidth, vh: innerHeight, y: Math.round(scrollY), docW: document.documentElement.scrollWidth, docH: document.documentElement.scrollHeight, userId: (window.EUI && window.EUI.userId) || null,
        header: { cls: h.className, bg: cs(h).backgroundColor, pe: cs(h).pointerEvents, backdrop: cs(h).backdropFilter, rect: rr(h) },
        inner: { opacity: cs(inner).opacity, transform: cs(inner).transform, inert: inner.inert, ariaHidden: inner.getAttribute('aria-hidden'), pe: cs(inner).pointerEvents, rect: rr(inner) },
        btn: { rect: rr(btn), opacity: cs(btn).opacity, transform: cs(btn).transform, pe: cs(btn).pointerEvents, visibility: cs(btn).visibility, tabIndex: btn.tabIndex, ariaHidden: btn.getAttribute('aria-hidden'), label: btn.getAttribute('aria-label'), hovered: btn.matches(':hover') },
        btnCenterHit: desc(document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2)),
        burgerCenterHit: desc(document.elementFromPoint(burger.getBoundingClientRect().x + 21, burger.getBoundingClientRect().y + 21)),
        headerStripHit: desc(document.elementFromPoint(120, Math.min(innerHeight - 2, 28))),
        burger: { rect: rr(burger), expanded: burger.getAttribute('aria-expanded'), cls: burger.className },
        nav: { show: nav.classList.contains('show'), rect: rr(nav), opacity: cs(nav).opacity, visibility: cs(nav).visibility, pe: cs(nav).pointerEvents, transform: cs(nav).transform, scrollTop: nav.scrollTop, scrollHeight: nav.scrollHeight, clientHeight: nav.clientHeight },
        bell: bell ? { rect: rr(bell), expanded: bell.getAttribute('aria-expanded') } : null,
        dd: dd ? { cls: dd.className, display: cs(dd).display, position: cs(dd).position, top: cs(dd).top, left: cs(dd).left, width: cs(dd).width, maxHeight: cs(dd).maxHeight, transform: cs(dd).transform, zIndex: cs(dd).zIndex, opacity: cs(dd).opacity, visibility: cs(dd).visibility, pe: cs(dd).pointerEvents, rect: rr(dd), inViewport: !!dr && dr.x >= -0.5 && dr.right <= innerWidth + 0.5 && dr.y >= 0 && dr.bottom <= innerHeight + 0.5, hits: ddHits } : null,
        bodyClass: document.body.className, active: document.activeElement && (document.activeElement.id || document.activeElement.className || document.activeElement.tagName)
    };
});

async function loadAt(w, h, label) {
    await page.cdp('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: w < 900 });
    await page.goto('http://127.0.0.1:5095/?nav-motion=' + label, { timeout: 30000 });
    await page.waitForFunction(() => document.readyState === 'complete' && !!document.getElementById('euiHeader') && !!document.getElementById('euiBackToTop'), undefined, { timeout: 15000 });
    await page.evaluate(async () => { await document.fonts.ready; window.scrollTo(0, 0); });
    await page.waitForFunction(() => !document.getElementById('euiHeader').classList.contains('is-scrolled') && getComputedStyle(document.querySelector('.eui-header__inner')).opacity === '1', undefined, { timeout: 6000 });
    await page.waitForTimeout(550);
}

async function compactAt(label) {
    await page.evaluate(() => window.scrollTo({ top: 520, left: 0, behavior: 'instant' }));
    await page.waitForFunction(() => document.getElementById('euiHeader').classList.contains('is-scrolled'), undefined, { timeout: 5000 });
    await page.waitForFunction(() => { const i = document.querySelector('.eui-header__inner'); const b = document.getElementById('euiBackToTop'); return getComputedStyle(i).opacity === '0' && getComputedStyle(b).opacity === '1'; }, undefined, { timeout: 5000 });
    await page.waitForTimeout(700);
}

async function returnTop() {
    await page.click('#euiBackToTop');
    await page.waitForFunction(() => window.scrollY <= 1, undefined, { timeout: 6000 });
    await page.waitForFunction(() => { const h = document.getElementById('euiHeader'); const i = h.querySelector('.eui-header__inner'); return !h.classList.contains('is-scrolled') && !i.inert && getComputedStyle(i).opacity === '1' && getComputedStyle(document.getElementById('euiBackToTop')).opacity === '0'; }, undefined, { timeout: 5000 });
    await page.waitForTimeout(650);
}

const specs = [
    { w: 390, h: 844, label: '390' },
    { w: 576, h: 800, label: '576' },
    { w: 600, h: 800, label: '600' },
    { w: 768, h: 900, label: '768' },
    { w: 844, h: 390, label: '844-landscape' },
    { w: 320, h: 568, label: '320' },
];

for (const spec of specs) {
    const { w, h, label } = spec;
    const rec = {};
    await loadAt(w, h, label);
    rec.top = await snap();
    if (label === '390') console.log('SHOT_TOP', await page.screenshot({ path: out + '/after-top-390.png' }));

    await compactAt(label);
    rec.compact = await snap();
    console.log('SHOT_COMPACT', label, await page.screenshot({ path: out + '/after-compact-' + label + '.png' }));

    await returnTop();
    rec.returned = await snap();
    if (label === '390') console.log('SHOT_RETURNED', await page.screenshot({ path: out + '/after-returned-390.png' }));

    // Mobile menu + notification dropdown at this width.
    await page.click('.eui-burger');
    await page.waitForFunction(() => document.querySelector('#primaryNav').classList.contains('show'), undefined, { timeout: 5000 });
    await page.waitForTimeout(700);
    rec.menu = await snap();
    if (label === '390') console.log('SHOT_MENU', await page.screenshot({ path: out + '/after-menu-390.png' }));
    await page.click('#notifToggle');
    await page.waitForFunction(() => { const d = document.getElementById('notifDropdown'); return !!d && getComputedStyle(d).display !== 'none' && d.classList.contains('show'); }, undefined, { timeout: 5000 });
    await page.waitForTimeout(400);
    rec.notif = await snap();
    console.log('SHOT_NOTIF', label, await page.screenshot({ path: out + '/after-notif-' + label + '.png' }));
    report.widths[label] = rec;

    const t = rec.top, c = rec.compact, r = rec.returned, n = rec.notif;
    console.log('RESULT', JSON.stringify({
        label, vw: t.vw, vh: t.vh, docW: t.docW, userId: t.userId,
        top: { y: t.y, cls: t.header.cls, innerOpacity: t.inner.opacity, inert: t.inner.inert, btnOpacity: t.btn.opacity, btnRect: t.btn.rect },
        compact: { y: c.y, cls: c.header.cls, headerPE: c.header.pe, headerBg: c.header.bg, innerOpacity: c.inner.opacity, inert: c.inner.inert, innerAria: c.inner.ariaHidden, btnRect: c.btn.rect, btnOpacity: c.btn.opacity, btnTransform: c.btn.transform, btnHitInside: c.btnCenterHit && c.btnCenterHit.insideBtn, burgerHitTag: c.burgerCenterHit && c.burgerCenterHit.tag, burgerHitInsideHeader: c.burgerCenterHit && c.burgerCenterHit.insideHeader },
        returned: { y: r.y, cls: r.header.cls, innerOpacity: r.inner.opacity, inert: r.inner.inert, btnOpacity: r.btn.opacity, active: r.active },
        menu: { navShow: rec.menu.nav.show, navRect: rec.menu.nav.rect, navClientH: rec.menu.nav.clientHeight, navScrollH: rec.menu.nav.scrollHeight, burgerExpanded: rec.menu.burger.expanded },
        notif: { bellRect: n.bell.rect, ddDisplay: n.dd.display, pos: n.dd.position, rect: n.dd.rect, width: n.dd.width, maxH: n.dd.maxHeight, transform: n.dd.transform, inViewport: n.dd.inViewport, hits: n.dd.hits.map(x => x.hit && { id: x.hit.id, inDropdown: x.hit.insideDropdown, tag: x.hit.tag }), navStillShow: n.nav.show }
    }));
}

// Extra: scrolling while a menu is open should both close it and compact the header; then return to the top.
await loadAt(390, 844, 'scroll-close');
await page.click('.eui-burger');
await page.waitForFunction(() => document.querySelector('#primaryNav').classList.contains('show'), undefined, { timeout: 5000 });
await page.waitForTimeout(500);
await compactAt('390-scroll-close');
report.extra.scrollWithMenuOpen = await snap();
console.log('SCROLL_CLOSE', JSON.stringify({ cls: report.extra.scrollWithMenuOpen.header.cls, navShow: report.extra.scrollWithMenuOpen.nav.show, bodyClass: report.extra.scrollWithMenuOpen.bodyClass, burgerExpanded: report.extra.scrollWithMenuOpen.burger.expanded, innerInert: report.extra.scrollWithMenuOpen.inner.inert }));
await returnTop();

// Extra: from the dropdown, the “查看全部通知” link still navigates to a readable notifications page.
await page.click('.eui-burger');
await page.waitForFunction(() => document.querySelector('#primaryNav').classList.contains('show'), undefined, { timeout: 5000 });
await page.waitForTimeout(600);
await page.click('#notifToggle');
await page.waitForFunction(() => { const d = document.getElementById('notifDropdown'); return !!d && getComputedStyle(d).display !== 'none' && d.classList.contains('show'); }, undefined, { timeout: 5000 });
await page.waitForTimeout(300);
const footerRect = await page.evaluate(() => { const a = document.querySelector('#notifDropdown .notif-footer a'); const r = a.getBoundingClientRect(); const h = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2); return { rect: [r.x, r.y, r.width, r.height], hitInsideLink: !!(h && h.closest('#notifDropdown .notif-footer a')), href: a.getAttribute('href') }; });
console.log('NOTIF_FOOTER_LINK', JSON.stringify(footerRect));
await page.click('#notifDropdown .notif-footer a');
await page.waitForFunction(() => location.pathname.toLowerCase().includes('/notifications'), undefined, { timeout: 8000 });
await page.waitForFunction(() => document.readyState === 'complete' && !!document.getElementById('mainContent'), undefined, { timeout: 8000 });
await page.waitForTimeout(500);
report.extra.notificationsPage = await page.evaluate(() => { const m = document.getElementById('mainContent'); const r = m.getBoundingClientRect(); const text = (m.innerText || '').replace(/\s+/g, ' ').trim(); return { url: location.href, title: document.title, mainRect: [r.x, r.y, r.width, r.height], textStart: text.slice(0, 140), textLen: text.length, scrollY: Math.round(scrollY), docW: document.documentElement.scrollWidth, vw: innerWidth, headerCls: document.getElementById('euiHeader').className, backToTopOpacity: getComputedStyle(document.getElementById('euiBackToTop')).opacity }; });
console.log('NOTIF_PAGE', JSON.stringify(report.extra.notificationsPage));
console.log('SHOT_NOTIF_PAGE', await page.screenshot({ path: out + '/after-notifications-page-390.png' }));

fs.writeFileSync(out + '/04-report.json', JSON.stringify(report, null, 2));
console.log('REPORT_WRITTEN', out + '/04-report.json');
console.log('DONE');
