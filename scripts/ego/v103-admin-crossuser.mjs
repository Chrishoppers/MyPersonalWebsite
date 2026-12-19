const task = await useTaskSpace("eidolon v1.0.3 移动与数据可见性");
const page = task.page("p1");
const sleep = (ms) => page.waitForTimeout(ms);
await page.cdp("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
await page.cdp("Network.setCacheDisabled", { cacheDisabled: true });
try { await page.goto("http://127.0.0.1:5088/Auth/Login?demo=admin&returnUrl=/Admin/Mbti"); } catch (e) { console.log("GOTO_WARN", String(e).slice(0, 100)); }
await page.waitForFunction(() => location.pathname.toLowerCase().startsWith("/admin/mbti") && !!document.querySelector("#mbtaPanel-overview .mbta-kpi"), undefined, { timeout: 25000 });
await sleep(900);
const api = await page.evaluate(async () => {
  const r = await fetch("/api/mbti/admin/sessions?page=1&pageSize=20", { headers: { "Accept": "application/json" } });
  const d = await r.json();
  return { status: r.status, total: d.total, dataOwners: d.dataOwners, usersWithSessions: d.usersWithSessions, users: d.users, items: d.items.map(x => ({ u: x.username, uid: x.userId, pid: x.publicId, type: x.mbtiType, title: x.title, status: x.status })) };
});
console.log("API_ALL", JSON.stringify(api));
await page.evaluate(() => document.querySelector('.mbta-tab[data-mbta-tab="sessions"]').click());
await sleep(1600);
console.log("UI_ALL", JSON.stringify(await page.evaluate(() => ({
  banner: document.querySelector("#mbtaPanel-sessions .mbta-scope-banner")?.innerText.replace(/\s+/g, " ").trim(),
  cards: document.querySelectorAll("#mbtaPanel-sessions .mbta-session-card").length,
  options: [...document.querySelector("#mbtaSessionsUser").options].map(o => o.textContent.trim()),
  userNames: [...document.querySelectorAll("#mbtaPanel-sessions .mbta-session-card .mbta-cell-strong")].map(x => x.textContent.trim()),
}))));
await page.evaluate(() => document.querySelector("#mbtaSessionsUser").scrollIntoView({ block: "center" }));
await sleep(500);
await page.screenshot({ path: "C:/Users/CSH/Desktop/1/scripts/ego-shots/v103-admin-crossuser-filter-mobile.png" });
await page.evaluate(() => { const s = document.querySelector("#mbtaSessionsUser"); s.value = "3"; s.dispatchEvent(new Event("change", { bubbles: true })); });
await sleep(1100);
console.log("UI_TESTER", JSON.stringify(await page.evaluate(() => ({
  banner: document.querySelector("#mbtaPanel-sessions .mbta-scope-banner")?.innerText.replace(/\s+/g, " ").trim(),
  cards: [...document.querySelectorAll("#mbtaPanel-sessions .mbta-session-card")].map(c => c.innerText.replace(/\s+/g, " ").slice(0, 220)),
  selected: document.querySelector("#mbtaSessionsUser")?.options[document.querySelector("#mbtaSessionsUser").selectedIndex]?.textContent.trim(),
}))));
await page.evaluate(() => document.querySelector("#mbtaPanel-sessions .mbta-scope-banner")?.scrollIntoView({ block: "start" }));
await sleep(500);
await page.screenshot({ path: "C:/Users/CSH/Desktop/1/scripts/ego-shots/v103-admin-crossuser-tester-mobile.png" });
await page.evaluate(() => document.querySelector("#mbtaPanel-sessions .mbta-session-card")?.click());
await sleep(1500);
console.log("DRAWER_TESTER", JSON.stringify(await page.evaluate(() => {
  const d = document.querySelector(".mbta-drawer");
  return { text: d ? d.innerText.replace(/\s+/g, " ").slice(0, 420) : null, hasAnswerTabs: !!document.querySelector(".mbta-detail-nav"), reportHeadline: document.querySelector(".mbta-summary-headline")?.innerText.replace(/\s+/g, " ").slice(0, 80), sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth };
})));
await page.screenshot({ path: "C:/Users/CSH/Desktop/1/scripts/ego-shots/v103-admin-crossuser-drawer-mobile.png" });
await page.evaluate(() => document.querySelector('[data-mbta-action="close-drawer"]')?.click());
await sleep(700);
await page.evaluate(() => document.querySelector('.mbta-tab[data-mbta-tab="users"]').click());
await sleep(1300);
console.log("USERS", JSON.stringify(await page.evaluate(() => [...document.querySelectorAll("#mbtaPanel-users .mbta-user-card")].map(c => ({ text: c.innerText.replace(/\s+/g, " ").slice(0, 180), view: c.querySelector("[data-mbta-view-user]")?.getAttribute("data-mbta-view-user") })))));
await page.evaluate(() => { const b = [...document.querySelectorAll("#mbtaPanel-users [data-mbta-view-user]")].find(x => x.getAttribute("data-mbta-view-user") === "3"); b?.scrollIntoView({ block: "center" }); });
await sleep(500);
await page.screenshot({ path: "C:/Users/CSH/Desktop/1/scripts/ego-shots/v103-admin-crossuser-users-mobile.png" });
await page.evaluate(() => { const b = [...document.querySelectorAll("#mbtaPanel-users [data-mbta-view-user]")].find(x => x.getAttribute("data-mbta-view-user") === "3"); b?.click(); });
await sleep(1600);
console.log("JUMP", JSON.stringify(await page.evaluate(() => ({ active: document.querySelector(".mbta-tab.is-active")?.innerText.replace(/\s+/g, " ").trim(), banner: document.querySelector("#mbtaPanel-sessions .mbta-scope-banner")?.innerText.replace(/\s+/g, " ").trim(), cards: [...document.querySelectorAll("#mbtaPanel-sessions .mbta-session-card")].map(c => c.innerText.replace(/\s+/g, " ").slice(0, 150)), sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth }))));
await page.screenshot({ path: "C:/Users/CSH/Desktop/1/scripts/ego-shots/v103-admin-crossuser-jump-mobile.png" });
