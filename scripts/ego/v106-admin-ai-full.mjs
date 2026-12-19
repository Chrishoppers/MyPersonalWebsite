const task = await useTaskSpace("eidolon v1.0.3 移动与数据可见性");
const page = task.page("p1");
const sleep = (ms) => page.waitForTimeout(ms);
await page.cdp("Network.setCacheDisabled", { cacheDisabled: true });
await page.cdp("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
try { await page.goto("http://127.0.0.1:5088/Admin/Mbti"); } catch (e) { console.log("GOTO_WARN"); }
await page.waitForFunction(() => location.pathname.toLowerCase().startsWith("/admin/mbti") && !!document.querySelector("#mbtaPanel-overview .mbta-kpi"), undefined, { timeout: 25000 });
await sleep(700);
await page.evaluate(() => document.querySelector('.mbta-tab[data-mbta-tab="ai"]').click());
await sleep(1400);
console.log("AI_LAYOUT", JSON.stringify(await page.evaluate(() => {
  const panel = document.querySelector("#mbtaPanel-ai");
  const vis = [...panel.querySelectorAll("*")].filter(e => { const s = getComputedStyle(e); const r = e.getBoundingClientRect(); return s.display !== "none" && r.width > 0; });
  const out = vis.filter(e => e.getBoundingClientRect().right > innerWidth + 1).slice(0, 8).map(e => ({ tag: e.tagName, cls: String(e.className).slice(0, 60), r: Math.round(e.getBoundingClientRect().right) }));
  const cards = panel.querySelectorAll(".mbta-log-card");
  return { panelH: Math.round(panel.getBoundingClientRect().height), cards: cards.length, firstCard: cards[0] ? { w: Math.round(cards[0].getBoundingClientRect().width), h: Math.round(cards[0].getBoundingClientRect().height) } : null, overflowEls: out, pageH: document.documentElement.scrollHeight, sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth };
})));
await page.screenshot({ path: "C:/Users/CSH/Desktop/1/scripts/ego-shots/v106-admin-ai-mobile-full.png", fullPage: true });
await page.evaluate(() => document.querySelector('.mbta-tab[data-mbta-tab="users"]').click());
await sleep(1300);
console.log("USERS_LAYOUT", JSON.stringify(await page.evaluate(() => {
  const panel = document.querySelector("#mbtaPanel-users");
  const cards = [...panel.querySelectorAll(".mbta-user-card")];
  const out = [...panel.querySelectorAll("*")].filter(e => { const s = getComputedStyle(e); const r = e.getBoundingClientRect(); return s.display !== "none" && r.width > 0 && r.right > innerWidth + 1; }).slice(0, 8).map(e => ({ tag: e.tagName, cls: String(e.className).slice(0, 60), r: Math.round(e.getBoundingClientRect().right) }));
  return { cards: cards.length, cardW: cards.map(c => Math.round(c.getBoundingClientRect().width)), overflowEls: out, pageH: document.documentElement.scrollHeight, sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth };
})));
await page.screenshot({ path: "C:/Users/CSH/Desktop/1/scripts/ego-shots/v106-admin-users-mobile-full.png", fullPage: true });
