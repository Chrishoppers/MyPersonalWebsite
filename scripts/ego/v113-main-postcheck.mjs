let task;
try { task = await useTaskSpace("eidolon delete semantics qa"); } catch (e) { task = await createTaskSpace("eidolon delete semantics main"); }
const page = task.page("p1");
const sleep = (ms) => page.waitForTimeout(ms);
await page.cdp("Network.setCacheDisabled", { cacheDisabled: true });
await page.cdp("Emulation.setDeviceMetricsOverride", { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
try { await page.goto("http://127.0.0.1:5088/Auth/Login?demo=admin&returnUrl=/Admin/Mbti"); } catch (e) { console.log("GOTO_WARN_ADMIN"); }
await page.waitForFunction(() => location.pathname.toLowerCase().startsWith("/admin/mbti") && !!document.querySelector("#mbtaPanel-overview .mbta-kpi"), undefined, { timeout: 30000 });
await sleep(700);
await page.evaluate(() => document.querySelector('.mbta-tab[data-mbta-tab="sessions"]').click());
await sleep(1500);
console.log("MAIN_ADMIN_LIST", JSON.stringify(await page.evaluate(() => {
  const rows = [...document.querySelectorAll("#mbtaPanel-sessions .mbta-sessions-table-wrap tbody tr")];
  const tr = rows.find(r => /tester/.test(r.textContent || ""));
  return { rows: rows.length, testerText: tr ? tr.innerText.replace(/\s+/g, " ").slice(0, 180) : null, hasUserDeletedPill: !!(tr && tr.querySelector(".mbta-user-deleted-pill")), pillAnywhere: document.querySelectorAll(".mbta-user-deleted-pill").length };
})));
await page.goto("http://127.0.0.1:5088/Auth/Login");
await sleep(700);
await page.fill('input[name="username"]', 'tester');
await page.fill('input[name="password"]', 'demo123456');
await page.click('#loginBtn');
await sleep(1500);
try { await page.goto("http://127.0.0.1:5088/Mbti/Report/d311ea90dfea484d9746a066df457d8a"); } catch (e) { console.log("GOTO_WARN_REPORT"); }
await page.waitForFunction(() => location.pathname.toLowerCase().startsWith("/mbti/report/") ? !!document.querySelector("#reportPage") : !!document.querySelector("#landingStatus .e-status-card"), undefined, { timeout: 20000 });
await sleep(1700);
console.log("MAIN_TESTER_REPORT", JSON.stringify(await page.evaluate(() => ({ url: location.pathname, reportPage: !!document.querySelector("#reportPage"), title: document.querySelector(".report-hero h1, #reportPage h1") ? document.querySelector("#reportPage h1").innerText.trim() : null, notice: document.querySelector(".e-notice") ? document.querySelector(".e-notice").innerText.replace(/\s+/g, " ").trim() : null, user: document.querySelector("[data-username]")?.getAttribute("data-username") || null }))));
