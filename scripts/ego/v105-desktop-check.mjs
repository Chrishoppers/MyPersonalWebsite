const task = await useTaskSpace("eidolon v1.0.3 移动与数据可见性");
const page = task.page("p1");
const sleep = (ms) => page.waitForTimeout(ms);
await page.cdp("Network.setCacheDisabled", { cacheDisabled: true });
await page.cdp("Emulation.setDeviceMetricsOverride", { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
try { await page.goto("http://127.0.0.1:5088/Admin/Mbti"); } catch (e) { console.log("GOTO_WARN"); }
await page.waitForFunction(() => location.pathname.toLowerCase().startsWith("/admin/mbti") && !!document.querySelector("#mbtaPanel-overview .mbta-kpi"), undefined, { timeout: 25000 });
await sleep(700);
await page.evaluate(() => document.querySelector('.mbta-tab[data-mbta-tab="sessions"]').click());
await sleep(1500);
console.log("DESKTOP", JSON.stringify(await page.evaluate(() => {
  const s = document.querySelector("#mbtaSessionsUser");
  const r = s.getBoundingClientRect();
  const w = document.querySelector("#mbtaPanel-sessions .mbta-sessions-table-wrap");
  const wr = w.getBoundingClientRect();
  return { userSel: { w: Math.round(r.width), h: Math.round(r.height), text: s.options[s.selectedIndex].textContent.trim() }, wrap: { cw: w.clientWidth, sw: w.scrollWidth }, sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth, rows: document.querySelectorAll("#mbtaPanel-sessions .mbta-sessions-table-wrap tbody tr").length };
})));
await page.screenshot({ path: "C:/Users/CSH/Desktop/1/scripts/ego-shots/v105-admin-sessions-desktop.png" });
