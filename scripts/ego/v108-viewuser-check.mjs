const task = await useTaskSpace("eidolon v1.0.3 移动与数据可见性");
const page = task.page("p1");
const sleep = (ms) => page.waitForTimeout(ms);
await page.cdp("Network.setCacheDisabled", { cacheDisabled: true });
await page.cdp("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
try { await page.goto("http://127.0.0.1:5088/Admin/Mbti"); } catch (e) { console.log("GOTO_WARN"); }
await page.waitForFunction(() => location.pathname.toLowerCase().startsWith("/admin/mbti") && !!document.querySelector("#mbtaPanel-overview .mbta-kpi"), undefined, { timeout: 25000 });
await sleep(600);
await page.evaluate(() => document.querySelector('.mbta-tab[data-mbta-tab="users"]').click());
await page.waitForFunction(() => document.querySelectorAll("#mbtaPanel-users .mbta-user-card").length >= 3, undefined, { timeout: 20000 });
await sleep(500);
const clicked = await page.evaluate(() => {
  const card = [...document.querySelectorAll("#mbtaPanel-users .mbta-user-card")].find(c => c.innerText.includes("tester"));
  const btn = card ? [...card.querySelectorAll("button")].find(b => b.innerText.includes("查看测评")) : null;
  if (!btn) return null;
  btn.click();
  return btn.innerText.trim();
});
console.log("CLICK", clicked);
await sleep(1600);
console.log("VIEWUSER", JSON.stringify(await page.evaluate(() => {
  const active = document.querySelector(".mbta-tab.is-active");
  const sel = document.querySelector("#mbtaSessionsUser");
  const scope = document.querySelector("#mbtaSessions .mbta-scope");
  const cards = [...document.querySelectorAll("#mbtaPanel-sessions .mbta-session-card")];
  const panel = document.querySelector("#mbtaPanel-sessions");
  return { activeTab: active ? active.getAttribute("data-mbta-tab") : null, selValue: sel ? sel.value : null, selText: sel && sel.options[sel.selectedIndex] ? sel.options[sel.selectedIndex].textContent.trim() : null, scopeText: scope ? scope.innerText.replace(/\s+/g, " ").slice(0, 120) : null, cards: cards.length, cardUsers: cards.map(c => (c.innerText.match(/tester|demo|admin/) || [""])[0]), panelDisplay: panel ? getComputedStyle(panel).display : null, sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth };
})));
await page.screenshot({ path: "C:/Users/CSH/Desktop/1/scripts/ego-shots/v108-viewuser-mobile.png" });
