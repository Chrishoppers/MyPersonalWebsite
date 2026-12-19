const task = await useTaskSpace("eidolon v1.0.3 移动与数据可见性");
const page = task.page("p1");
const sleep = (ms) => page.waitForTimeout(ms);
await page.cdp("Network.setCacheDisabled", { cacheDisabled: true });
async function loadAdmin() {
  try { await page.goto("http://127.0.0.1:5088/Admin/Mbti"); } catch (e) { console.log("GOTO_WARN"); }
  await page.waitForFunction(() => location.pathname.toLowerCase().startsWith("/admin/mbti") && !!document.querySelector("#mbtaPanel-overview .mbta-kpi"), undefined, { timeout: 25000 });
  await sleep(700);
}
await page.cdp("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
await loadAdmin();
await page.evaluate(() => document.querySelector('.mbta-tab[data-mbta-tab="sessions"]').click());
await sleep(1400);
await page.evaluate(() => { const s = document.querySelector("#mbtaSessionsUser"); s.value = "3"; s.dispatchEvent(new Event("change", { bubbles: true })); });
await sleep(900);
console.log("CARD_390", JSON.stringify(await page.evaluate(() => {
  const card = document.querySelector("#mbtaPanel-sessions .mbta-session-card");
  const grid = card.querySelector(".mbta-sc-grid");
  const badge = card.querySelector(".mbta-validity");
  const first = grid.children[0];
  const br = badge.getBoundingClientRect(), fr = first.getBoundingClientRect(), gr = grid.getBoundingClientRect(), cr = card.getBoundingClientRect();
  const cells = [...grid.children].map(c => ({ l: Math.round(c.getBoundingClientRect().left), r: Math.round(c.getBoundingClientRect().right), h: Math.round(c.getBoundingClientRect().height), over: c.scrollWidth > c.clientWidth + 1 }));
  return { cardW: Math.round(cr.width), gap: getComputedStyle(grid).gap, badge: { l: Math.round(br.left), r: Math.round(br.right), h: Math.round(br.height), inFirst: br.left >= fr.left - 1 && br.right <= fr.right + 1, wrap: getComputedStyle(badge).whiteSpace }, cells, sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth };
})));
await page.evaluate(() => document.querySelector("#mbtaPanel-sessions .mbta-session-card").scrollIntoView({ block: "center" }));
await sleep(500);
await page.screenshot({ path: "C:/Users/CSH/Desktop/1/scripts/ego-shots/v104-admin-tester-card-390.png" });
await page.cdp("Emulation.setDeviceMetricsOverride", { width: 360, height: 800, deviceScaleFactor: 1, mobile: true });
await loadAdmin();
await page.evaluate(() => document.querySelector('.mbta-tab[data-mbta-tab="sessions"]').click());
await sleep(1400);
await page.evaluate(() => { const s = document.querySelector("#mbtaSessionsUser"); s.value = "3"; s.dispatchEvent(new Event("change", { bubbles: true })); });
await sleep(900);
console.log("CARD_360", JSON.stringify(await page.evaluate(() => {
  const card = document.querySelector("#mbtaPanel-sessions .mbta-session-card");
  const grid = card.querySelector(".mbta-sc-grid");
  const badge = card.querySelector(".mbta-validity");
  const first = grid.children[0];
  const br = badge.getBoundingClientRect(), fr = first.getBoundingClientRect();
  return { cardW: Math.round(card.getBoundingClientRect().width), badgeInFirst: br.left >= fr.left - 1 && br.right <= fr.right + 1, cells: [...grid.children].map(c => ({ w: Math.round(c.getBoundingClientRect().width), h: Math.round(c.getBoundingClientRect().height), over: c.scrollWidth > c.clientWidth + 1 })), sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth, tabs: [...document.querySelectorAll(".mbta-tab")].map(t => { const r = t.getBoundingClientRect(); return { l: Math.round(r.left), r: Math.round(r.right), vis: r.right <= innerWidth + 1 }; }) };
})));
await page.evaluate(() => document.querySelector("#mbtaPanel-sessions .mbta-scope-banner")?.scrollIntoView({ block: "start" }));
await sleep(500);
await page.screenshot({ path: "C:/Users/CSH/Desktop/1/scripts/ego-shots/v104-admin-tester-card-360.png" });
await page.cdp("Emulation.setDeviceMetricsOverride", { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
await loadAdmin();
await page.evaluate(() => document.querySelector('.mbta-tab[data-mbta-tab="sessions"]').click());
await sleep(1400);
console.log("DESKTOP_1440", JSON.stringify(await page.evaluate(() => ({
  tableDisplay: getComputedStyle(document.querySelector("#mbtaPanel-sessions .mbta-sessions-table-wrap")).display,
  cardsDisplay: getComputedStyle(document.querySelector("#mbtaPanel-sessions .mbta-session-cards")).display,
  rows: document.querySelectorAll("#mbtaPanel-sessions .mbta-sessions-table-wrap tbody tr").length,
  options: [...document.querySelector("#mbtaSessionsUser").options].map(o => o.textContent.trim()),
  sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth,
}))));
await page.screenshot({ path: "C:/Users/CSH/Desktop/1/scripts/ego-shots/v104-admin-sessions-desktop.png" });
